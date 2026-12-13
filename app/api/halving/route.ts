import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  describeHalf,
  isConverged,
  parseIds,
  splitHalves,
  type HalvingPaper,
} from "@/lib/halving";
import { callChat, type LlmMode } from "@/lib/llm";
import { createHash } from "node:crypto";

interface PaperRow {
  id: number;
  arxiv_id: string;
  title: string;
  abstract: string;
  published: string;
  venue: string | null;
}

interface DecisionRow {
  id: number;
  round: number;
  chosen: string;
  eliminated: string;
}

type PaperWithVenue = HalvingPaper & { venue: string | null };

function loadInbox(): PaperWithVenue[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, arxiv_id, title, abstract, published, venue FROM papers WHERE status = 'inbox' ORDER BY id")
    .all() as unknown as PaperRow[];
  return rows.map((r) => ({
    id: r.id,
    arxivId: r.arxiv_id,
    title: r.title,
    abstract: r.abstract,
    published: r.published,
    venue: r.venue,
  }));
}

function attachVenue<T extends { id: number }>(items: T[], papers: PaperWithVenue[]) {
  const metricsById = new Map<number, { jcrQuartile: string | null; impactFactor: string | null; dataYear: string | null }>();
  const db = getDb();
  const snapshots = db
    .prepare("SELECT query_hash, response FROM fetch_snapshots WHERE source = 'letpub' ORDER BY id")
    .all() as unknown as { query_hash: string; response: string }[];
  const snapshotByHash = new Map(snapshots.map((snapshot) => [snapshot.query_hash, snapshot.response]));
  for (const paper of papers) {
    try {
      const snapshot = snapshotByHash.get(createHash("sha256").update(paper.title).digest("hex"));
      const value = snapshot ? JSON.parse(snapshot) as { matched?: boolean; jcrQuartile?: string; impactFactorLabel?: string; dataYear?: string } : null;
      metricsById.set(paper.id, {
        jcrQuartile: value?.matched ? value.jcrQuartile ?? null : null,
        impactFactor: value?.matched ? value.impactFactorLabel ?? null : null,
        dataYear: value?.matched ? value.dataYear ?? null : null,
      });
    } catch {
      metricsById.set(paper.id, { jcrQuartile: null, impactFactor: null, dataYear: null });
    }
  }
  return items.map((item) => {
    return { ...item, ...metricsById.get(item.id) };
  });
}

function loadDecisions(): DecisionRow[] {
  const db = getDb();
  return db
    .prepare("SELECT id, round, chosen, eliminated FROM decisions ORDER BY id")
    .all() as unknown as DecisionRow[];
}

function buildState() {
  const papers = loadInbox();
  const decisions = loadDecisions();

  const eliminated = new Set<number>();
  for (const d of decisions) for (const id of parseIds(d.eliminated)) eliminated.add(id);

  const remaining = papers.filter((p) => !eliminated.has(p.id));
  const round = decisions.length + 1;
  const converged = isConverged(remaining.length);

  const base = {
    started: decisions.length > 0,
    round,
    remainingCount: remaining.length,
    total: papers.length,
    converged,
    history: decisions.map((d) => ({
      round: d.round,
      chosen: parseIds(d.chosen).length,
      eliminated: parseIds(d.eliminated).length,
    })),
  };

  if (converged) {
    return {
      ...base,
      convergedPapers: attachVenue(remaining.map((p) => ({
        id: p.id,
        arxivId: p.arxivId,
        title: p.title,
        published: p.published,
      })), remaining),
      halves: null,
    };
  }

  const { A, B } = splitHalves(remaining);
  const halfA = describeHalf(A, "A");
  const halfB = describeHalf(B, "B");
  return {
    ...base,
    convergedPapers: null,
    halves: [
      {
        ...halfA,
        reps: attachVenue(halfA.reps, remaining),
      },
      {
        ...halfB,
        reps: attachVenue(halfB.reps, remaining),
      },
    ],
  };
}

export async function GET() {
  try {
    return NextResponse.json(buildState());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/* ------------------------------------------------------------------ *
 * AI 半区归纳：给 A/B 各生成一句主题归纳。
 * 模型调用只走 lib/llm.ts 的 callChat（唯一入口），不新建第二个模型入口。
 * ------------------------------------------------------------------ */

/** 控制上下文长度：半区超过 8 篇时，只取按编号顺序的前 8 篇（确定性，与 splitHalves 的排序一致） */
const SAMPLE_LIMIT = 8;
const ABSTRACT_LIMIT = 160;

function buildSummaryPrompt(half: HalvingPaper[]): string {
  const sampled = half.slice(0, SAMPLE_LIMIT);
  const years = sampled
    .map((p) => p.published.slice(0, 4))
    .filter(Boolean)
    .sort();
  const yearText =
    years.length === 0
      ? "—"
      : years[0] === years[years.length - 1]
        ? years[0]
        : `${years[0]}–${years[years.length - 1]}`;

  const lines = sampled.map(
    (p, i) => `${i + 1}. ${p.title}\n   ${p.abstract.slice(0, ABSTRACT_LIMIT)}`,
  );

  return [
    "你是建筑立面图像分割方向的论文助手。下面是一个折半筛选候选池中「这一半」的论文样本。",
    `这一半共 ${half.length} 篇，以下按编号顺序抽取前 ${sampled.length} 篇；年份 ${yearText}。`,
    "",
    ...lines,
    "",
    '请归纳这一半论文的共同主题。只输出 JSON，格式固定：{"topic":"不超过12字的中文主题标签","summary":"不超过50字的一句中文归纳"}',
    "不要罗列论文标题，不要复述摘要。",
  ].join("\n");
}

function parseSummary(raw: string): { topic: string; summary: string } | null {
  const stripped = raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(stripped.slice(start, end + 1)) as { topic?: unknown; summary?: unknown };
    const topic = String(obj.topic ?? "").trim();
    const summary = String(obj.summary ?? "").trim();
    if (!topic && !summary) return null;
    return { topic: topic.slice(0, 12), summary: summary.slice(0, 50) };
  } catch {
    return null;
  }
}

interface HalfSummaryResult {
  topic: string | null;
  summary: string | null;
  source: "live" | "cache" | "heuristic";
  note?: string;
  halfCount: number;
  sampledCount: number;
}

async function summarizeHalf(half: HalvingPaper[], mode: LlmMode): Promise<HalfSummaryResult> {
  const prompt = buildSummaryPrompt(half);
  const res = await callChat(prompt, mode);
  const parsed = res.text ? parseSummary(res.text) : null;

  const base = {
    halfCount: half.length,
    sampledCount: Math.min(half.length, SAMPLE_LIMIT),
  };

  if ((res.source === "live" || res.source === "cache") && parsed) {
    return { ...base, topic: parsed.topic, summary: parsed.summary, source: res.source, note: res.note };
  }

  return {
    ...base,
    topic: null,
    summary: null,
    source: "heuristic",
    note: res.note ?? "模型不可用，使用规则特征",
  };
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const body = (await request.json()) as { action?: string; side?: string; mode?: string };
    const action = body.action;

    if (action === "summarize") {
      const mode: LlmMode = body.mode === "live" ? "live" : "replay";

      const papers = loadInbox();
      const decisions = loadDecisions();
      const eliminated = new Set<number>();
      for (const d of decisions) for (const id of parseIds(d.eliminated)) eliminated.add(id);
      const remaining = papers.filter((p) => !eliminated.has(p.id));

      if (isConverged(remaining.length)) {
        return NextResponse.json({ error: "已收敛，没有两半可归纳" }, { status: 400 });
      }

      const halves = splitHalves(remaining);
      // 串行：避免并发触发模型服务的限流或两次不同步的缓存写入
      const A = await summarizeHalf(halves.A, mode);
      const B = await summarizeHalf(halves.B, mode);

      return NextResponse.json({ A, B });
    }

    if (action === "choose") {
      const side = body.side;
      if (side !== "A" && side !== "B") {
        return NextResponse.json({ error: "side 必须是 A 或 B" }, { status: 400 });
      }

      const papers = loadInbox();
      const decisions = loadDecisions();
      const eliminated = new Set<number>();
      for (const d of decisions) for (const id of parseIds(d.eliminated)) eliminated.add(id);
      const remaining = papers.filter((p) => !eliminated.has(p.id));

      if (isConverged(remaining.length)) {
        return NextResponse.json({ error: "已收敛，不能再折半" }, { status: 400 });
      }

      const halves = splitHalves(remaining);
      const chosen = side === "A" ? halves.A : halves.B;
      const dropped = side === "A" ? halves.B : halves.A;

      db.prepare("INSERT INTO decisions (round, chosen, eliminated) VALUES (?, ?, ?)").run(
        decisions.length + 1,
        JSON.stringify(chosen.map((p) => p.id)),
        JSON.stringify(dropped.map((p) => p.id)),
      );

      return NextResponse.json(buildState());
    }

    if (action === "undo") {
      const decisions = loadDecisions();
      if (decisions.length === 0) {
        return NextResponse.json({ error: "没有可撤销的轮次" }, { status: 400 });
      }
      db.prepare("DELETE FROM decisions WHERE id = ?").run(decisions[decisions.length - 1].id);
      return NextResponse.json(buildState());
    }

    if (action === "reset") {
      db.exec("DELETE FROM decisions");
      return NextResponse.json(buildState());
    }

    return NextResponse.json({ error: "未知 action" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
