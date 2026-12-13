import { callChat, callChatStream, type LlmMode, type ScoreSource } from "./llm";

/**
 * 右侧 AI 面板的"控制协议"。
 * 模型只被允许返回两种动作：跳转某个已存在的页面，或什么都不做。
 * 不开放任意 URL，避免它把界面带到一个不存在的路由。
 */

export type ChatAction = { type: "navigate"; path: string } | { type: "none" };

export interface ChatCard {
  label: string;
  value: string;
}

export interface ChatReply {
  reply: string;
  action: ChatAction;
  cards: ChatCard[];
  source: ScoreSource;
  note?: string;
}

export const ALLOWED_PATHS = ["/", "/papers", "/halving", "/knowledge", "/profile"] as const;

const PATH_LABEL: Record<string, string> = {
  "/": "首页看板",
  "/papers": "全部论文",
  "/halving": "折半筛选",
  "/knowledge": "知识库",
  "/profile": "偏好画像",
};

/** 无模型时的规则路由：保证离线也有可用体验 */
export function routeByRules(text: string): ChatAction {
  const t = text.toLowerCase();
  if (/折半|筛选|挑|收敛/.test(t)) return { type: "navigate", path: "/halving" };
  if (/知识库|已读|入库|导出/.test(t)) return { type: "navigate", path: "/knowledge" };
  if (/画像|偏好|兴趣|探索/.test(t)) return { type: "navigate", path: "/profile" };
  if (/论文|列表|全部|搜索|找/.test(t)) return { type: "navigate", path: "/papers" };
  if (/首页|看板|今天|统计|概览/.test(t)) return { type: "navigate", path: "/" };
  return { type: "none" };
}

function buildPrompt(messages: { role: string; content: string }[], stats: Record<string, number>) {
  const history = messages
    .slice(-6)
    .map((m) => `${m.role === "assistant" ? "助手" : "用户"}：${m.content}`)
    .join("\n");

  return [
    "你是 海洲 的界面助手。海洲 是一个论文筛选工具：抓取 arXiv 论文，三轮折半收敛到几篇，人工确认后入知识库，可导出。",
    "",
    `当前数据：论文总数 ${stats.total}，今日新增 ${stats.todayNew}，待读积压 ${stats.backlog}，已入库 ${stats.kept}。`,
    "",
    "你可以控制左侧界面，但只能用这些路径：",
    ...ALLOWED_PATHS.map((p) => `- ${p} → ${PATH_LABEL[p]}`),
    "",
    '只输出 JSON，格式固定：{"reply":"一句话回答","action":{"type":"navigate","path":"/halving"},"cards":[{"label":"待读","value":"38"}]}',
    '- 不需要跳转时 action 写 {"type":"none"}；cards 可为空数组。',
    "- reply 用中文，不超过 60 字，直接给结论，不要说“作为一个AI”。",
    "",
    "对话：",
    history,
  ].join("\n");
}

function parseLoose(raw: string): { reply?: string; action?: unknown; cards?: unknown } | null {
  const stripped = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(stripped.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalizeAction(value: unknown): ChatAction {
  if (!value || typeof value !== "object") return { type: "none" };
  const v = value as { type?: unknown; path?: unknown };
  if (v.type !== "navigate") return { type: "none" };
  const path = String(v.path ?? "");
  if (!(ALLOWED_PATHS as readonly string[]).includes(path)) return { type: "none" };
  return { type: "navigate", path };
}

function normalizeCards(value: unknown): ChatCard[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is { label?: unknown; value?: unknown } => Boolean(x && typeof x === "object"))
    .slice(0, 4)
    .map((x) => ({ label: String(x.label ?? "").slice(0, 12), value: String(x.value ?? "").slice(0, 12) }))
    .filter((c) => c.label.length > 0);
}

export async function chatControl(
  messages: { role: string; content: string }[],
  mode: LlmMode,
  stats: Record<string, number>,
): Promise<ChatReply> {
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  return finishChat(await callChat(buildPrompt(messages, stats), mode), lastUser, stats);
}

function partialReply(raw: string): string | null {
  const key = /"reply"\s*:\s*"/.exec(raw);
  if (!key) return null;
  let value = "";
  for (let index = key.index + key[0].length; index < raw.length; index += 1) {
    const character = raw[index];
    if (character === '"') return value;
    if (character !== "\\") {
      value += character;
      continue;
    }
    const escaped = raw[index + 1];
    if (!escaped) break;
    const escapes: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
    if (escaped === "u") {
      const digits = raw.slice(index + 2, index + 6);
      if (!/^[\da-f]{4}$/i.test(digits)) break;
      value += String.fromCharCode(Number.parseInt(digits, 16));
      index += 5;
    } else if (escaped in escapes) {
      value += escapes[escaped];
      index += 1;
    } else {
      break;
    }
  }
  return value;
}

export async function chatControlStream(
  messages: { role: string; content: string }[],
  mode: LlmMode,
  stats: Record<string, number>,
  onReplyDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<ChatReply> {
  const lastUser = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  let raw = "";
  let emitted = "";
  const result = await callChatStream(buildPrompt(messages, stats), mode, (delta) => {
    raw += delta;
    const partial = partialReply(raw);
    if (partial && partial.startsWith(emitted) && partial.length > emitted.length) {
      onReplyDelta(partial.slice(emitted.length));
      emitted = partial;
    }
  }, signal);
  if (result.text && emitted.length === 0) {
    const partial = partialReply(result.text);
    if (partial) onReplyDelta(partial);
  }
  return finishChat(result, lastUser, stats);
}

function finishChat(
  result: Awaited<ReturnType<typeof callChat>>,
  lastUser: string,
  stats: Record<string, number>,
): ChatReply {
  const ruleAction = routeByRules(lastUser);
  const cards: ChatCard[] = [
    { label: "待读积压", value: String(stats.backlog ?? 0) },
    { label: "今日新增", value: String(stats.todayNew ?? 0) },
  ];

  if (result.text) {
    const parsed = parseLoose(result.text);
    if (parsed && typeof parsed.reply === "string" && parsed.reply.trim()) {
      return {
        reply: parsed.reply.trim().slice(0, 160),
        action: normalizeAction(parsed.action),
        cards: normalizeCards(parsed.cards),
        source: result.source,
        note: result.note,
      };
    }
  }

  // 降级：规则回复（离线 / 无 Key / 调用失败 都走这里）
  const fallbackReply: Record<string, string> = {
    "/halving": "打开折半筛选：两半各给 3 篇代表作，选更像的一边，3 轮收敛到 3 篇。",
    "/knowledge": "已入库的都在这。勾选后可导出 JSON 或 Markdown。",
    "/profile": "这是你的偏好画像，由折半决策推导而来，可手动改权重。",
    "/papers": "全部论文列表，可按标题或 arXiv 编号过滤。",
    "/": "首页看板：今日新增、积压、建议读的 5 篇。",
  };

  return {
    reply:
      ruleAction.type === "navigate"
        ? fallbackReply[ruleAction.path] ?? "已为你切换到对应页面。"
        : `当前积压 ${stats.backlog ?? 0} 篇、今日新增 ${stats.todayNew ?? 0} 篇。可以说“开始折半”或“看看知识库”。`,
    action: ruleAction,
    cards,
    source: result.source,
    note: result.note,
  };
}
