"use client";

import { useEffect, useRef, useState } from "react";
import { useMode } from "@/lib/useMode";

interface ScoreResponse {
  relevance: number;
  reason: string;
  source: "live" | "cache" | "heuristic";
  mode: "live" | "replay";
  configured: boolean;
  note?: string;
}

const SOURCE_LABEL: Record<ScoreResponse["source"], string> = {
  live: "模型实时返回",
  cache: "命中缓存（可回放）",
  heuristic: "规则打分（降级）",
};

const SOURCE_STYLE: Record<ScoreResponse["source"], string> = {
  live: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cache: "bg-sky-50 text-sky-700 ring-sky-200",
  heuristic: "bg-amber-50 text-amber-700 ring-amber-500/30",
};

function scoreColor(v: number) {
  if (v >= 70) return "text-emerald-700";
  if (v >= 40) return "text-amber-700";
  return "text-zinc-400";
}

async function readEventStream(
  response: Response,
  onEvent: (event: string, data: unknown) => void,
): Promise<void> {
  if (!response.ok) {
    const body = (await response.json()) as { error?: string };
    throw new Error(body.error ?? `HTTP ${response.status}`);
  }
  if (!response.body) throw new Error("浏览器未收到流式响应");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let event = "message";
  let data = "";
  const dispatch = () => {
    if (data) onEvent(event, JSON.parse(data) as unknown);
    event = "message";
    data = "";
  };
  while (true) {
    const { done, value } = await reader.read();
    pending += decoder.decode(value, { stream: !done });
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) dispatch();
      else if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (done) break;
  }
  if (pending.startsWith("data:")) data += pending.slice(5).trim();
  dispatch();
}

export function ScorePanel({ paperId }: { paperId: number }) {
  const [mode] = useMode();
  const [result, setResult] = useState<ScoreResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stages, setStages] = useState<string[]>([]);
  const [streamedReason, setStreamedReason] = useState("");
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), [mode, paperId]);
  async function run() {
    if (loading) return;
    setLoading(true);
    setError(null);
    setStages([]);
    setStreamedReason("");
    setResult(null);
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const res = await fetch("/api/score", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ paperId, mode }),
        signal: controller.signal,
      });
      let receivedResult = false;
      await readEventStream(res, (event, data) => {
        if (event === "stage") {
          const stage = data as { label: string };
          setStages((current) => [...current, stage.label]);
        } else if (event === "delta") {
          setStreamedReason((current) => current + (data as { text: string }).text);
        } else if (event === "result") {
          setResult(data as ScoreResponse);
          receivedResult = true;
        } else if (event === "error") {
          throw new Error((data as { error: string }).error);
        }
      });
      if (!receivedResult) throw new Error("流式响应结束，但没有收到评分结果");
    } catch (e: unknown) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setLoading(false);
      requestRef.current = null;
    }
  }

  return (
    <section className="mt-8 rounded-xl bg-white p-4 ring-1 ring-zinc-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-500">AI 相关性打分</h2>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading}
          className="rounded-lg border border-sky-600 bg-transparent px-3 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-50"
        >
          {loading ? "AI 正在思考…" : result ? "重新打分" : "打分"}
        </button>
      </div>

      {loading && (
        <ol className="mt-3 space-y-1 text-sm text-zinc-500" aria-live="polite">
          {stages.map((stage, index) => (
            <li key={`${index}-${stage}`} className="flex items-center gap-2">
              <span className={index === stages.length - 1 ? "animate-pulse text-sky-600" : "text-emerald-600"}>
                {index === stages.length - 1 ? "●" : "✓"}
              </span>
              {stage}
            </li>
          ))}
        </ol>
      )}
      {loading && streamedReason && (
        <p className="mt-2 border-l-2 border-sky-300 pl-3 text-sm text-zinc-500" aria-live="polite">
          评分依据生成中：{streamedReason}<span className="animate-pulse">▍</span>
        </p>
      )}

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">
          打分失败：{error}
        </p>
      )}

      {result && !loading && (
        <div className="mt-3">
          <div className="flex items-baseline gap-3">
            <span className={`font-mono text-3xl ${scoreColor(result.relevance)}`}>
              {result.relevance}
            </span>
            <span className="text-xs text-zinc-500">/ 100</span>
            <span
              className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ring-1 ${SOURCE_STYLE[result.source]}`}
            >
              {SOURCE_LABEL[result.source]}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-zinc-700">{result.reason}</p>
          {result.note && <p className="mt-1 text-[11px] text-amber-700">{result.note}</p>}
        </div>
      )}

      {!result && !loading && !error && (
        <p className="mt-3 text-sm text-zinc-500">
          当前模式：{mode === "live" ? "实时（有 Key）" : "离线（断网可用）"}。点「打分」试试。
        </p>
      )}
    </section>
  );
}
