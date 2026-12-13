import { createHash } from "node:crypto";
import { getDb } from "./db";

/**
 * 全项目唯一的模型调用入口。
 * 三条路径，全部落 llm_calls，保证可回放：
 *   live      → 真调模型（temperature=0），成功即缓存
 *   replay    → 只查缓存，零外部请求；未命中则用规则分
 *   heuristic → 无 Key 或调用失败时的确定性降级
 * 任何新增的模型调用都必须走这里，否则 REPLAY 会失效（docs/11 第 3 节）。
 */

export type LlmMode = "live" | "replay";
export type ScoreSource = "live" | "cache" | "heuristic";

export interface ScoreResult {
  relevance: number;
  reason: string;
  source: ScoreSource;
  mode: LlmMode;
  configured: boolean;
  note?: string;
}

interface Cfg {
  base: string;
  key: string;
  model: string;
  configured: boolean;
}

function cfg(): Cfg {
  const base = (process.env.LLM_BASE_URL ?? "").trim();
  const key = (process.env.LLM_API_KEY ?? "").trim();
  const model = (process.env.LLM_MODEL ?? "deepseek-chat").trim();
  return { base, key, model, configured: Boolean(base && key) };
}

export function isConfigured(): boolean {
  return cfg().configured;
}

const SYSTEM_PROMPT = [
  "你是建筑立面图像分割（building facade image segmentation）方向的研究助手。",
  "用户给一篇论文的标题与摘要，你判断它与该方向的相关程度。",
  '只输出 JSON，格式固定：{"relevance": <0-100 的整数>, "reason": "<不超过 40 字的中文理由>"}',
  "relevance 判据：直接做立面/建筑表面分割 80 以上；用分割方法服务于建筑或城市理解 60-79；",
  "仅含通用分割技术可迁移 40-59；与立面无关 40 以下。",
].join("\n");

const STRONG_SIGNALS = ["facade", "façade", "building", "street view", "aerial", "urban", "parsing", "balcony", "window"];
const WEAK_SIGNALS = ["segmentation", "semantic", "dataset", "benchmark", "transformer", "diffusion"];

function hashOf(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function buildPrompt(paper: { title: string; abstract: string }): string {
  return `${SYSTEM_PROMPT}\n\n标题：${paper.title}\n\n摘要：${paper.abstract.slice(0, 1200)}`;
}

/** 确定性规则打分：没有外部依赖，同输入必得同输出 */
export function heuristicScore(paper: { title: string; abstract: string }): {
  relevance: number;
  reason: string;
} {
  const text = `${paper.title} ${paper.abstract}`.toLowerCase();

  const strongHits = STRONG_SIGNALS.filter((w) => text.includes(w));
  const weakHits = WEAK_SIGNALS.filter((w) => text.includes(w));

  let score = 38 + strongHits.length * 8 + weakHits.length * 3;
  if (/facade/i.test(paper.title)) score += 12;
  score = Math.max(5, Math.min(95, score));

  const reason =
    strongHits.length > 0
      ? `命中领域词 ${strongHits.slice(0, 3).join("、")}，规则估计相关性 ${score}。`
      : `未命中立面/建筑领域词，规则估计相关性 ${score}。`;

  return { relevance: score, reason };
}

export function countScoreSignals(paper: { title: string; abstract: string }): number {
  const text = `${paper.title} ${paper.abstract}`.toLowerCase();
  return [...STRONG_SIGNALS, ...WEAK_SIGNALS].filter((signal) => text.includes(signal)).length;
}

function partialJsonString(raw: string, field: string): string | null {
  const key = new RegExp(`"${field}"\\s*:\\s*"`, "u").exec(raw);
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

function getCached(hash: string): { relevance: number; reason: string } | null {
  const db = getDb();
  const row = db.prepare("SELECT response FROM llm_calls WHERE prompt_hash = ?").get(hash) as
    | { response: string }
    | undefined;
  if (!row) return null;
  try {
    const v = JSON.parse(row.response) as { relevance?: number; reason?: string };
    if (typeof v.relevance === "number" && typeof v.reason === "string") {
      return { relevance: v.relevance, reason: v.reason };
    }
    return null;
  } catch {
    return null;
  }
}

function putCache(hash: string, model: string, request: string, value: { relevance: number; reason: string }) {
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO llm_calls (prompt_hash, model, request, response, replayable) VALUES (?, ?, ?, ?, 1)",
  ).run(hash, model, request, JSON.stringify(value));
}

function parseJsonLoose(raw: string): { relevance: number; reason: string } {
  const stripped = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) throw new Error("响应里没有 JSON");
  const obj = JSON.parse(stripped.slice(start, end + 1)) as { relevance?: unknown; reason?: unknown };
  const relevance = Number(obj.relevance);
  if (!Number.isFinite(relevance)) throw new Error("relevance 不是数字");
  return {
    relevance: Math.max(0, Math.min(100, Math.round(relevance))),
    reason: String(obj.reason ?? "").slice(0, 120) || "（模型未给理由）",
  };
}

async function callModel(c: Cfg, prompt: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${c.base.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${c.key}`,
      },
      body: JSON.stringify({
        model: c.model,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`HTTP ${res.status}：${body.slice(0, 120)}`);
    }

    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error("响应里没有 content");
    return content;
  } finally {
    clearTimeout(timer);
  }
}

async function callModelStream(
  c: Cfg,
  prompt: string,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 15000);
  let raw = "";
  try {
    const res = await fetch(`${c.base.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${c.key}`,
      },
      body: JSON.stringify({
        model: c.model,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
        stream: true,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`HTTP ${res.status}：${body.slice(0, 120)}`);
    }
    if (!res.body) throw new Error("模型未返回流式响应");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        let payload: { choices?: { delta?: { content?: string } }[] };
        try {
          payload = JSON.parse(data) as typeof payload;
        } catch {
          continue;
        }
        const delta = payload.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta) {
          raw += delta;
          onDelta(delta);
        }
      }
    }
    if (pending.startsWith("data:")) {
      const data = pending.slice(5).trim();
      if (data && data !== "[DONE]") {
        const payload = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
        const delta = payload.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta) {
          raw += delta;
          onDelta(delta);
        }
      }
    }
    if (!raw) throw new Error("流式响应里没有 content");
    return raw;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (controller.signal.aborted) throw new Error("模型调用超时（15 秒）");
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

export async function scorePaper(
  paper: { title: string; abstract: string },
  mode: LlmMode,
): Promise<ScoreResult> {
  const c = cfg();
  const prompt = buildPrompt(paper);
  const liveHash = hashOf(`${c.model}\n${prompt}`);
  const heuristicHash = hashOf(`heuristic-v1\n${prompt}`);

  // REPLAY：只查缓存，绝不发请求
  if (mode === "replay") {
    const cached = getCached(liveHash) ?? getCached(heuristicHash);
    if (cached) {
      return { ...cached, source: "cache", mode, configured: c.configured };
    }
    const h = heuristicScore(paper);
    putCache(heuristicHash, "heuristic-v1", prompt, h);
    return {
      ...h,
      source: "heuristic",
      mode,
      configured: c.configured,
      note: "离线模式且无缓存，使用规则打分",
    };
  }

  // LIVE 但没有 Key
  if (!c.configured) {
    const h = heuristicScore(paper);
    putCache(heuristicHash, "heuristic-v1", prompt, h);
    return {
      ...h,
      source: "heuristic",
      mode,
      configured: false,
      note: "未配置 LLM_API_KEY，已降级为规则打分",
    };
  }

  // LIVE 真调
  try {
    const raw = await callModel(c, prompt);
    const parsed = parseJsonLoose(raw);
    putCache(liveHash, c.model, prompt, parsed);
    return { ...parsed, source: "live", mode, configured: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const h = heuristicScore(paper);
    putCache(heuristicHash, "heuristic-v1", prompt, h);
    return {
      ...h,
      source: "heuristic",
      mode,
      configured: true,
      note: `模型调用失败，已降级：${message.slice(0, 100)}`,
    };
  }
}

export async function scorePaperStream(
  paper: { title: string; abstract: string },
  mode: LlmMode,
  signal: AbortSignal,
  onReason: (text: string) => void,
): Promise<ScoreResult> {
  const c = cfg();
  const prompt = buildPrompt(paper);
  const liveHash = hashOf(`${c.model}\n${prompt}`);
  const heuristicHash = hashOf(`heuristic-v1\n${prompt}`);

  if (mode === "replay") {
    const cached = getCached(liveHash) ?? getCached(heuristicHash);
    if (cached) return { ...cached, source: "cache", mode, configured: c.configured };
    const result = heuristicScore(paper);
    putCache(heuristicHash, "heuristic-v1", prompt, result);
    return { ...result, source: "heuristic", mode, configured: c.configured, note: "离线模式且无缓存，使用规则打分" };
  }
  if (!c.configured) {
    const result = heuristicScore(paper);
    putCache(heuristicHash, "heuristic-v1", prompt, result);
    return { ...result, source: "heuristic", mode, configured: false, note: "未配置 LLM_API_KEY，已降级为规则打分" };
  }
  try {
    let raw = "";
    let emittedReason = "";
    const response = await callModelStream(c, prompt, (delta) => {
      raw += delta;
      const reason = partialJsonString(raw, "reason");
      if (reason && reason.startsWith(emittedReason) && reason.length > emittedReason.length) {
        onReason(reason.slice(emittedReason.length));
        emittedReason = reason;
      }
    }, signal);
    const parsed = parseJsonLoose(response);
    putCache(liveHash, c.model, prompt, parsed);
    return { ...parsed, source: "live", mode, configured: true };
  } catch (error) {
    if (signal.aborted) throw error;
    const message = error instanceof Error ? error.message : String(error);
    const result = heuristicScore(paper);
    putCache(heuristicHash, "heuristic-v1", prompt, result);
    return {
      ...result,
      source: "heuristic",
      mode,
      configured: true,
      note: `模型调用失败，已降级：${message.slice(0, 100)}`,
    };
  }
}

/* ------------------------------------------------------------------ *
 * 通用对话调用：给右侧 AI 面板用。
 * 仍然只有本文件出现 chat/completions —— 架构约束不能破。
 * ------------------------------------------------------------------ */

export interface ChatTextResult {
  text: string;
  source: ScoreSource;
  configured: boolean;
  note?: string;
}

export async function callChat(prompt: string, mode: LlmMode): Promise<ChatTextResult> {
  const c = cfg();
  const liveHash = hashOf(`${c.model}\n${prompt}`);
  const fallbackHash = hashOf(`fallback-chat-v1\n${prompt}`);

  if (mode === "replay") {
    const cached = getCachedText(liveHash) ?? getCachedText(fallbackHash);
    if (cached) return { text: cached, source: "cache", configured: c.configured };
    return { text: "", source: "heuristic", configured: c.configured, note: "离线模式且无缓存" };
  }

  if (!c.configured) {
    return {
      text: "",
      source: "heuristic",
      configured: false,
      note: "未配置 LLM_API_KEY，使用规则回复",
    };
  }

  try {
    const raw = await callModel(c, prompt);
    putCacheText(liveHash, c.model, prompt, raw);
    return { text: raw, source: "live", configured: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      text: "",
      source: "heuristic",
      configured: true,
      note: `模型调用失败，已降级：${message.slice(0, 100)}`,
    };
  }
}

export async function callChatStream(
  prompt: string,
  mode: LlmMode,
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<ChatTextResult> {
  const c = cfg();
  const liveHash = hashOf(`${c.model}\n${prompt}`);
  const fallbackHash = hashOf(`fallback-chat-v1\n${prompt}`);
  if (mode === "replay") {
    const cached = getCachedText(liveHash) ?? getCachedText(fallbackHash);
    return cached
      ? { text: cached, source: "cache", configured: c.configured }
      : { text: "", source: "heuristic", configured: c.configured, note: "离线模式且无缓存" };
  }
  if (!c.configured) {
    return { text: "", source: "heuristic", configured: false, note: "未配置 LLM_API_KEY，使用规则回复" };
  }
  try {
    const raw = await callModelStream(c, prompt, onDelta, signal);
    putCacheText(liveHash, c.model, prompt, raw);
    return { text: raw, source: "live", configured: true };
  } catch (error) {
    if (signal.aborted) throw error;
    const message = error instanceof Error ? error.message : String(error);
    return { text: "", source: "heuristic", configured: true, note: `模型调用失败，已降级：${message.slice(0, 100)}` };
  }
}

function getCachedText(hash: string): string | null {
  const db = getDb();
  const row = db.prepare("SELECT response FROM llm_calls WHERE prompt_hash = ?").get(hash) as
    | { response: string }
    | undefined;
  if (!row) return null;
  try {
    const v = JSON.parse(row.response) as { text?: string };
    return typeof v.text === "string" ? v.text : null;
  } catch {
    return null;
  }
}

function putCacheText(hash: string, model: string, request: string, text: string) {
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO llm_calls (prompt_hash, model, request, response, replayable) VALUES (?, ?, ?, ?, 1)",
  ).run(hash, model, request, JSON.stringify({ text }));
}
