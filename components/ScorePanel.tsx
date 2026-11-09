"use client";

import { useState } from "react";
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

export function ScorePanel({ paperId }: { paperId: number }) {
  const [mode] = useMode();
  const [result, setResult] = useState<ScoreResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/score", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ paperId, mode }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setResult(body as ScoreResponse);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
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
        <p className="mt-3 animate-pulse text-sm text-zinc-400">
          AI 正在思考<span className="animate-pulse">…</span>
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
