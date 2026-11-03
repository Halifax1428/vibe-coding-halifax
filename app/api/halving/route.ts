import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  describeHalf,
  isConverged,
  parseIds,
  splitHalves,
  type HalvingPaper,
} from "@/lib/halving";

interface PaperRow {
  id: number;
  arxiv_id: string;
  title: string;
  abstract: string;
  published: string;
}

interface DecisionRow {
  id: number;
  round: number;
  chosen: string;
  eliminated: string;
}

function loadInbox(): HalvingPaper[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, arxiv_id, title, abstract, published FROM papers WHERE status = 'inbox' ORDER BY id")
    .all() as unknown as PaperRow[];
  return rows.map((r) => ({
    id: r.id,
    arxivId: r.arxiv_id,
    title: r.title,
    abstract: r.abstract,
    published: r.published,
  }));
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
      convergedPapers: remaining.map((p) => ({
        id: p.id,
        arxivId: p.arxivId,
        title: p.title,
        published: p.published,
      })),
      halves: null,
    };
  }

  const { A, B } = splitHalves(remaining);
  return {
    ...base,
    convergedPapers: null,
    halves: [describeHalf(A, "A"), describeHalf(B, "B")],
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

export async function POST(request: Request) {
  try {
    const db = getDb();
    const body = (await request.json()) as { action?: string; side?: string };
    const action = body.action;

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
