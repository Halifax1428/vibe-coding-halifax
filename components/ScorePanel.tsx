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
  live: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  cache: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
  heuristic: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
};

function scoreColor(v: number) {
  if (v >= 70) return "text-emerald-300";
  if (v >= 40) return "text-amber-300";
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
    <section className="mt-8 rounded-xl bg-zinc-900/40 p-4 ring-1 ring-zinc-800/70">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-500">AI 相关性打分</h2>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading}
          className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm text-white transition-colors hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-50"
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
        <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300 ring-1 ring-red-500/30">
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
          <p className="mt-2 text-sm leading-relaxed text-zinc-300">{result.reason}</p>
          {result.note && <p className="mt-1 text-[11px] text-amber-400/80">{result.note}</p>}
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
