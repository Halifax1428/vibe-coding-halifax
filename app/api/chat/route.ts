import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { chatControl } from "@/lib/chat";
import type { LlmMode } from "@/lib/llm";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      messages?: unknown;
      mode?: unknown;
    };

    const messages = Array.isArray(body.messages)
      ? body.messages
          .filter((m): m is { role: string; content: string } =>
            Boolean(m && typeof m === "object" && "content" in m && "role" in m),
          )
          .map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content).slice(0, 800),
          }))
          .slice(-10)
      : [];

    if (messages.length === 0) {
      return NextResponse.json({ error: "没有消息" }, { status: 400 });
    }

    const mode: LlmMode = body.mode === "live" ? "live" : "replay";

    const db = getDb();
    const one = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
    const stats = {
      total: one("SELECT COUNT(*) AS n FROM papers"),
      todayNew: one("SELECT COUNT(*) AS n FROM papers WHERE date(created_at) = date('now')"),
      backlog: one("SELECT COUNT(*) AS n FROM papers WHERE status = 'inbox'"),
      kept: one("SELECT COUNT(*) AS n FROM papers WHERE status = 'kept'"),
    };

    const reply = await chatControl(messages, mode, stats);
    return NextResponse.json(reply);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
