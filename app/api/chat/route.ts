import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { chatControlStream } from "@/lib/chat";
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

    const encoder = new TextEncoder();
    const abortController = new AbortController();
    const onAbort = () => abortController.abort();
    request.signal.addEventListener("abort", onAbort, { once: true });
    if (request.signal.aborted) abortController.abort();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        try {
          send("stage", { label: "正在整理对话与当前论文数据" });
          send("stage", { label: "正在生成答复" });
          const reply = await chatControlStream(
            messages,
            mode,
            stats,
            (text) => send("delta", { text }),
            abortController.signal,
          );
          if (abortController.signal.aborted) return;
          send("result", reply);
          controller.close();
        } catch (error) {
          if (!abortController.signal.aborted) {
            const message = error instanceof Error ? error.message : String(error);
            send("error", { error: message });
            controller.close();
          }
        } finally {
          request.signal.removeEventListener("abort", onAbort);
        }
      },
      cancel() {
        abortController.abort();
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
