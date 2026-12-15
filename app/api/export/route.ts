import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

interface Row {
  id: number;
  arxiv_id: string;
  source: string;
  title: string;
  abstract: string;
  published: string;
  venue: string | null;
  relevance: number | null;
  status: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { ids?: unknown; format?: unknown };
    const ids = Array.isArray(body.ids)
      ? body.ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    if (ids.length === 0) {
      return NextResponse.json({ error: "至少选择一篇" }, { status: 400 });
    }

    const format = body.format === "md" ? "md" : "json";
    const db = getDb();
    const placeholders = ids.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT id, arxiv_id, source, title, abstract, published, venue, relevance, status
         FROM papers WHERE id IN (${placeholders}) ORDER BY published DESC`,
      )
      .all(...ids) as unknown as Row[];

    if (rows.length === 0) {
      return NextResponse.json({ error: "没有匹配的论文" }, { status: 404 });
    }

    const payload = rows.map((r) => ({
      source: r.source,
      identifier: r.arxiv_id,
      title: r.title,
      abstract: r.abstract,
      venue: r.venue,
      relevance: r.relevance,
      published: r.published,
    }));

    const date = new Date().toISOString().slice(0, 10);

    if (format === "md") {
      const md = [
        `# 海洲 知识库导出`,
        ``,
        `导出日期：${date} · 共 ${payload.length} 篇`,
        ``,
        ...payload.map(
          (p, i) =>
            [
              `## ${i + 1}. ${p.title}`,
              ``,
              `- ${p.source === "openalex" ? "OpenAlex" : "arXiv"}：${p.identifier}`,
              `- 发表：${p.published.slice(0, 10)}`,
              `- venue：${p.venue ?? "—"}`,
              `- 相关性：${p.relevance ?? "—"}`,
              ``,
              `${p.abstract}`,
              ``,
            ].join("\n"),
        ),
      ].join("\n");

      return new NextResponse(md, {
        headers: {
          "content-type": "text/markdown; charset=utf-8",
          "content-disposition": `attachment; filename="haizhou-${date}.md"`,
        },
      });
    }

    return new NextResponse(JSON.stringify({ exportedAt: date, count: payload.length, papers: payload }, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="haizhou-${date}.json"`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
