import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { parseTags } from "@/lib/text";

/** 冷启动：用户勾选若干兴趣标签，生成初始画像（不需要历史决策） */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { tags?: unknown };
    const raw = Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim()).filter(Boolean) : [];

    if (raw.length < 1) {
      return NextResponse.json({ error: "至少选 1 个标签" }, { status: 400 });
    }
    if (raw.length > 10) {
      return NextResponse.json({ error: "最多 10 个标签" }, { status: 400 });
    }

    const tags = parseTags(
      JSON.stringify(raw.map((tag) => ({ tag: tag.toLowerCase(), weight: 60 }))),
    );

    const db = getDb();
    db.prepare(
      `INSERT INTO profile (id, tags, origin, updated_at) VALUES (1, ?, 'bootstrap', datetime('now'))
       ON CONFLICT(id) DO UPDATE SET tags = excluded.tags, origin = 'bootstrap', updated_at = datetime('now')`,
    ).run(JSON.stringify(tags));

    return NextResponse.json({ ok: true, tags, origin: "bootstrap" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
