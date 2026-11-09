import { NextResponse, connection } from "next/server";
import { getDb, isReplayMode } from "@/lib/db";

// 注意：next.config.ts 已开启 cacheComponents，此文件不能写 export const dynamic。
// 两者互斥，会报 "Route segment config dynamic is not compatible with nextConfig.cacheComponents"。
//
// 但也不能什么都不写：node:sqlite 是同步驱动，构建期查询会静默完成，
// Next 会把 GET 当成可预渲染 → 生产环境返回构建那一刻的数据（永远是旧的）。
// 官方解法是在查询前 await connection()，声明"这一行之后必须等请求到达才执行"。

export interface PaperRow {
  id: number;
  arxiv_id: string;
  title: string;
  abstract: string;
  published: string;
  authors: string;
  status: string;
  source: string;
  venue: string | null;
  cited_by: number | null;
  relevance: number | null;
  created_at: string;
  comment: string | null;
  code_url: string | null;
  has_code: number | null;
}

export async function GET() {
  try {
    // 必须：否则构建期会把查询结果固化成静态响应
    await connection();

    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM papers ORDER BY published DESC")
      .all() as unknown as PaperRow[];

    const papers = rows.map((r) => ({
      id: r.id,
      arxivId: r.arxiv_id,
      title: r.title,
      abstract: r.abstract,
      published: r.published,
      authors: JSON.parse(r.authors || "[]") as string[],
      status: r.status,
      source: r.source,
      venue: r.venue,
      citedBy: r.cited_by,
      relevance: r.relevance,
      createdAt: r.created_at,
      comment: r.comment ?? "",
      codeUrl: r.code_url,
      hasCode: (r.has_code ?? 0) === 1,
    }));

    const byStatus = db
      .prepare("SELECT status, COUNT(*) AS n FROM papers GROUP BY status")
      .all() as unknown as { status: string; n: number }[];

    return NextResponse.json({
      mode: isReplayMode() ? "replay" : "live",
      count: papers.length,
      stats: Object.fromEntries(byStatus.map((s) => [s.status, s.n])),
      papers,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
