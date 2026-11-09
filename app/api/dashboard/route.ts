import { NextResponse, connection } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    // 同步驱动 + 构建期预渲染 = 数据被冻结，必须声明为请求期执行
    await connection();

    const db = getDb();

    const one = <T,>(sql: string, ...args: unknown[]): T => db.prepare(sql).get(...(args as never[])) as T;

    const todayNew = one<{ n: number }>(
      "SELECT COUNT(*) AS n FROM papers WHERE date(created_at) = date('now')",
    ).n;
    const backlog = one<{ n: number }>("SELECT COUNT(*) AS n FROM papers WHERE status = 'inbox'").n;
    const kept = one<{ n: number }>("SELECT COUNT(*) AS n FROM papers WHERE status = 'kept'").n;
    const total = one<{ n: number }>("SELECT COUNT(*) AS n FROM papers").n;

    // 有相关性分的优先，其次按发表时间；NULL 排最后
    const suggested = db
      .prepare(
        `SELECT id, arxiv_id, title, published, relevance, status
         FROM papers
         WHERE status IN ('inbox', 'shortlisted')
         ORDER BY (relevance IS NULL), relevance DESC, published DESC
         LIMIT 5`,
      )
      .all() as unknown as {
      id: number;
      arxiv_id: string;
      title: string;
      published: string;
      relevance: number | null;
      status: string;
    }[];

    return NextResponse.json({
      todayNew,
      backlog,
      kept,
      total,
      suggested: suggested.map((r) => ({
        id: r.id,
        arxivId: r.arxiv_id,
        title: r.title,
        published: r.published,
        relevance: r.relevance,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
