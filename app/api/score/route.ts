import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { countScoreSignals, isConfigured, scorePaperStream, type LlmMode } from "@/lib/llm";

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

    const paper = { title: row.title, abstract: row.abstract };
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
          send("stage", { label: `正在检查论文文本中的 ${countScoreSignals(paper)} 个领域信号` });
          send("stage", { label: "正在请求评分并校验结构化结果" });
          const result = await scorePaperStream(paper, mode, abortController.signal, (text) => send("delta", { text }));
          if (abortController.signal.aborted) return;
          if (result.source !== "heuristic" || result.relevance > 0) {
            db.prepare("UPDATE papers SET relevance = ? WHERE id = ?").run(result.relevance, paperId);
          }
          send("result", { paperId, ...result });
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
