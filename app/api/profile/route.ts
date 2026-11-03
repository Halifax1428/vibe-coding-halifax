import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { parseIds } from "@/lib/halving";
import { deriveTags, matchScore, parseTags, pickExploration, type Tag } from "@/lib/text";

interface PaperRow {
  id: number;
  arxiv_id: string;
  title: string;
  abstract: string;
  published: string;
}

function loadDecisions() {
  const db = getDb();
  return db.prepare("SELECT chosen, eliminated FROM decisions ORDER BY id").all() as unknown as {
    chosen: string;
    eliminated: string;
  }[];
}

function loadPapers(): PaperRow[] {
  const db = getDb();
  return db
    .prepare("SELECT id, arxiv_id, title, abstract, published FROM papers ORDER BY id")
    .all() as unknown as PaperRow[];
}

function stored(): { tags: Tag[]; origin: string; updatedAt: string } | null {
  const db = getDb();
  const row = db.prepare("SELECT tags, origin, updated_at FROM profile WHERE id = 1").get() as
    | { tags: string; origin: string; updated_at: string }
    | undefined;
  if (!row) return null;
  return { tags: parseTags(row.tags), origin: row.origin, updatedAt: row.updated_at };
}

function save(tags: Tag[], origin: string) {
  const db = getDb();
  db.prepare(
    `INSERT INTO profile (id, tags, origin, updated_at) VALUES (1, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET tags = excluded.tags, origin = excluded.origin, updated_at = datetime('now')`,
  ).run(JSON.stringify(tags), origin);
}

/** 从决策历史推导画像 */
function derived(): Tag[] {
  const decisions = loadDecisions();
  if (decisions.length === 0) return [];
  const byId = new Map(loadPapers().map((p) => [p.id, p]));
  const chosenTexts: string[] = [];
  const eliminatedTexts: string[] = [];
  for (const d of decisions) {
    for (const id of parseIds(d.chosen)) {
      const p = byId.get(id);
      if (p) chosenTexts.push(`${p.title} ${p.abstract}`);
    }
    for (const id of parseIds(d.eliminated)) {
      const p = byId.get(id);
      if (p) eliminatedTexts.push(`${p.title} ${p.abstract}`);
    }
  }
  return deriveTags(chosenTexts, eliminatedTexts);
}

export async function GET() {
  try {
    const decisions = loadDecisions();
    const s = stored();

    let tags: Tag[];
    let origin: string;

    if (s && (s.origin === "manual" || s.origin === "bootstrap")) {
      tags = s.tags;
      origin = s.origin;
    } else {
      tags = derived();
      origin = "derived";
      if (tags.length > 0) save(tags, "derived");
    }

    // 探索推荐：20% 那条通道（docs/04 方案 D），与折半互不污染
    const inbox = loadPapers().filter((p) => {
      return true;
    });
    const exploration = pickExploration(
      inbox.map((p) => ({ item: p, text: `${p.title} ${p.abstract}` })),
      tags,
      2,
    ).map((p) => ({
      id: p.id,
      arxivId: p.arxiv_id,
      title: p.title,
      published: p.published,
      match: matchScore(`${p.title} ${p.abstract}`, tags),
    }));

    return NextResponse.json({
      tags,
      origin,
      updatedAt: s?.updatedAt ?? null,
      decisions: decisions.length,
      exploration,
      canDerive: decisions.length > 0,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as { tags?: unknown };
    const tags = parseTags(JSON.stringify(body.tags ?? []));
    if (tags.length === 0) {
      return NextResponse.json({ error: "至少保留一个标签" }, { status: 400 });
    }
    save(tags, "manual");
    return NextResponse.json({ ok: true, tags, origin: "manual" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
