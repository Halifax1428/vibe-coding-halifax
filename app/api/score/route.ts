import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isConfigured, scorePaper, type LlmMode } from "@/lib/llm";

export async function GET() {
  return NextResponse.json({ configured: isConfigured() });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { paperId?: unknown; mode?: unknown };
    const paperId = Number(body.paperId);
    if (!Number.isInteger(paperId) || paperId <= 0) {
      return NextResponse.json({ error: "非法 paperId" }, { status: 400 });
    }

    const mode: LlmMode = body.mode === "live" ? "live" : "replay";

    const db = getDb();
    const row = db.prepare("SELECT id, title, abstract FROM papers WHERE id = ?").get(paperId) as
      | { id: number; title: string; abstract: string }
      | undefined;
    if (!row) {
      return NextResponse.json({ error: "论文不存在" }, { status: 404 });
    }

    const result = await scorePaper({ title: row.title, abstract: row.abstract }, mode);

    // 把分数写回 papers，供看板 / 导出使用
    if (result.source !== "heuristic" || result.relevance > 0) {
      db.prepare("UPDATE papers SET relevance = ? WHERE id = ?").run(result.relevance, paperId);
    }

    return NextResponse.json({ paperId, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
