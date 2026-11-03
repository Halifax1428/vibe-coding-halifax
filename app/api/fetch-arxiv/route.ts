import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ARXIV_QUERY, fetchArxiv, parseAtom, type ArxivPaper } from "@/lib/arxiv";

function insertMany(papers: ArxivPaper[]): { added: number; total: number } {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO papers (arxiv_id, title, abstract, published, authors, status, source)
     VALUES (?, ?, ?, ?, ?, 'inbox', 'arxiv')`,
  );
  let added = 0;
  for (const p of papers) {
    const r = stmt.run(p.arxivId, p.title, p.abstract, p.published, JSON.stringify(p.authors));
    added += Number(r.changes);
  }
  const total = (db.prepare("SELECT COUNT(*) AS n FROM papers").get() as { n: number }).n;
  return { added, total };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { mode?: unknown };
    const mode = body.mode === "live" ? "live" : "replay";
    const db = getDb();
    const queryHash = createHash("sha256").update(ARXIV_QUERY).digest("hex");

    if (mode === "replay") {
      // 离线：不发请求，改用最近一次快照 —— 这就是"可复现"的证据
      const snap = db
        .prepare(
          "SELECT response FROM fetch_snapshots WHERE source = 'arxiv' AND query_hash = ? ORDER BY id DESC LIMIT 1",
        )
        .get(queryHash) as { response: string } | undefined;

      if (!snap) {
        return NextResponse.json(
          { error: "离线模式没有可用快照。请先在「实时」模式下抓取一次。" },
          { status: 400 },
        );
      }

      const papers = parseAtom(snap.response);
      const { added, total } = insertMany(papers);
      return NextResponse.json({ mode, source: "snapshot", added, total, parsed: papers.length });
    }

    const { raw, papers } = await fetchArxiv();

    db.prepare(
      "INSERT INTO fetch_snapshots (source, query_hash, response) VALUES ('arxiv', ?, ?)",
    ).run(queryHash, raw);

    const { added, total } = insertMany(papers);
    return NextResponse.json({ mode, source: "live", added, total, parsed: papers.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
