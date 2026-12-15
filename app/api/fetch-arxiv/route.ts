import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb, getSettings } from "@/lib/db";
import { fetchArxiv, parseAtom, type ArxivPaper } from "@/lib/arxiv";
import { resolveCcfVenueFromReference } from "@/lib/ccf";

function insertMany(papers: ArxivPaper[]): { added: number; total: number } {
  const db = getDb();
  const count = () => (db.prepare("SELECT COUNT(*) AS n FROM papers").get() as { n: number }).n;

  // UPSERT：已存在的论文只回填元数据，不动 status 与 title。
  // 这样"给老数据补代码链接"不需要清库重灌。
  const stmt = db.prepare(
    `INSERT INTO papers
       (arxiv_id, title, abstract, published, authors, status, source, venue, comment, code_url, has_code)
     VALUES (?, ?, ?, ?, ?, 'inbox', 'arxiv', ?, ?, ?, ?)
     ON CONFLICT(arxiv_id) DO UPDATE SET
       venue     = COALESCE(papers.venue, excluded.venue),
       comment  = excluded.comment,
       code_url = excluded.code_url,
       has_code = excluded.has_code`,
  );

  const before = count();
  for (const p of papers) {
    stmt.run(
      p.arxivId,
      p.title,
      p.abstract,
      p.published,
      JSON.stringify(p.authors),
      resolveCcfVenueFromReference(p.journalRef),
      p.comment,
      p.codeUrl,
      p.hasCode ? 1 : 0,
    );
  }
  const after = count();

  return { added: after - before, total: after };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { mode?: unknown };
    const mode = body.mode === "live" ? "live" : "replay";
    const db = getDb();

    // 检索方向来自 settings（界面可改），不再写死
    const { arxivQuery: query, topic } = getSettings();
    const queryHash = createHash("sha256").update(query).digest("hex");

    if (mode === "replay") {
      const snap = db
        .prepare(
          "SELECT response FROM fetch_snapshots WHERE source = 'arxiv' AND query_hash = ? ORDER BY id DESC LIMIT 1",
        )
        .get(queryHash) as { response: string } | undefined;

      if (!snap) {
        return NextResponse.json(
          {
            error: `离线模式没有「${topic}」的可用快照。请先在「实时」模式下抓取一次（查询：${query}）。`,
          },
          { status: 400 },
        );
      }

      const papers = parseAtom(snap.response);
      const { added, total } = insertMany(papers);
      return NextResponse.json({
        mode,
        source: "snapshot",
        topic,
        query,
        added,
        total,
        parsed: papers.length,
        withCode: papers.filter((p) => p.hasCode).length,
      });
    }

    const { raw, papers } = await fetchArxiv(query);

    db.prepare(
      "INSERT INTO fetch_snapshots (source, query_hash, response) VALUES ('arxiv', ?, ?)",
    ).run(queryHash, raw);

    const { added, total } = insertMany(papers);
    return NextResponse.json({
      mode,
      source: "live",
      topic,
      query,
      added,
      total,
      parsed: papers.length,
      withCode: papers.filter((p) => p.hasCode).length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
