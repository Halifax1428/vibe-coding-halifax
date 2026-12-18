"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMode } from "@/lib/useMode";

interface Rep {
  id: number;
  arxivId: string;
  title: string;
  published: string;
  jcrQuartile: string | null;
  impactFactor: string | null;
  dataYear: string | null;
}

interface Half {
  side: "A" | "B";
  ids: number[];
  reps: Rep[];
  features: string[];
}

interface State {
  started: boolean;
  round: number;
  remainingCount: number;
  total: number;
  converged: boolean;
  halves: Half[] | null;
  convergedPapers: Rep[] | null;
  history: { round: number; chosen: number; eliminated: number }[];
}

interface HalfSummary {
  topic: string | null;
  summary: string | null;
  source: "live" | "cache" | "heuristic";
  note?: string;
  halfCount: number;
  sampledCount: number;
}

type Summaries = { A: HalfSummary; B: HalfSummary } | null;

/** 沿用已有来源表达：与 ScorePanel / ChatPanel 一致的三色三标签，不新造模式系统 */
const SUMMARY_SOURCE_LABEL: Record<HalfSummary["source"], string> = {
  live: "模型实时返回",
  cache: "命中缓存",
  heuristic: "规则兜底",
};

const SUMMARY_SOURCE_STYLE: Record<HalfSummary["source"], string> = {
  live: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cache: "bg-sky-50 text-sky-700 ring-sky-200",
  heuristic: "bg-amber-50 text-amber-700 ring-amber-200",
};

export default function HalvingPage() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outgoing, setOutgoing] = useState<"A" | "B" | null>(null);

  const [mode] = useMode();
  const [summaryState, setSummaryState] = useState<{ mode: typeof mode; value: Summaries } | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const summaries = summaryState?.mode === mode ? summaryState.value : null;

  // 请求代号：任何会使在途 summarize 结果失效的动作都递增它。
  // 旧请求返回时若代号对不上，就丢弃结果，避免过期摘要覆盖当前模式/轮次。
  const seqRef = useRef(0);

  useEffect(() => {
    seqRef.current += 1;
  }, [mode]);

  const fetchState = useCallback(async (): Promise<State> => {
    const res = await fetch("/api/halving");
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body as State;
  }, []);

  const load = useCallback(async () => {
    // 状态重取意味着当前轮次可能已变化，作废在途的 summarize
    seqRef.current += 1;
    setSummaryState(null);
    try {
      setState(await fetchState());
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [fetchState]);

  useEffect(() => {
    let active = true;
    void fetchState()
      .then((body) => {
        if (!active) return;
        seqRef.current += 1;
        setSummaryState(null);
        setState(body);
        setError(null);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [fetchState]);

  async function summarize() {
    if (summarizing) return;
    const seq = ++seqRef.current; // 本次请求的代号
    const requestMode = mode;
    setSummarizing(true);
    setSummaryError(null);
    try {
      const res = await fetch("/api/halving", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "summarize", mode }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      if (seq !== seqRef.current || requestMode !== mode) return; // 过期请求，丢弃结果
      setSummaryState({ mode: requestMode, value: body as Summaries });
    } catch (e: unknown) {
      if (seq !== seqRef.current || requestMode !== mode) return; // 过期请求，丢弃错误提示
      setSummaryError(e instanceof Error ? e.message : String(e));
    } finally {
      setSummarizing(false);
    }
  }

  async function choose(side: "A" | "B") {
    if (busy) return;
    setBusy(true);
    setOutgoing(side);
    seqRef.current += 1;
    setSummaryState(null);
    try {
      // 让"淘汰"看得见：动画 200ms 后再发请求
      await new Promise((r) => setTimeout(r, 200));
      const res = await fetch("/api/halving", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "choose", side }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setState(body);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOutgoing(null);
      setBusy(false);
    }
  }

  async function undo() {
    if (busy || !state?.started) return;
    setBusy(true);
    seqRef.current += 1;
    setSummaryState(null);
    try {
      const res = await fetch("/api/halving", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "undo" }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setState(body);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(id: number, status: string) {
    try {
      const res = await fetch(`/api/papers/${id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const progress = state ? Math.min(1, 1 - state.remainingCount / Math.max(state.total, 1)) : 0;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="mb-6 flex items-center gap-2 text-sm">
        <Link
          href="/"
          className="rounded-md px-2 py-1 text-zinc-400 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          ← 返回
        </Link>
        <span className="text-zinc-700">/</span>
        <span className="text-zinc-700">折半筛选</span>
      </nav>

      <header className="border-b border-zinc-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">折半筛选</h1>
        <p className="mt-1 text-sm text-zinc-500">
          每轮砍掉一半，3 轮从 20 篇收敛到 3 篇。选你觉得更值得读的那一半。
        </p>

        {state && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>
                第 <span className="font-mono text-zinc-800">{state.round}</span> 轮 · 剩余{" "}
                <span className="font-mono text-zinc-800">{state.remainingCount}</span> 篇
              </span>
              <span className="font-mono text-zinc-500">{Math.round(progress * 100)}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100">
              <div
                className="h-full rounded-full bg-sky-500 transition-all duration-300"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </div>
        )}
      </header>

      {error && (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </p>
      )}

      {!state && !error && <p className="mt-6 animate-pulse text-sm text-zinc-500">加载中…</p>}

      {/* 收敛后：人工筛选 */}
      {state?.converged && state.convergedPapers && (
        <section className="mt-8">
          <div className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 ring-1 ring-emerald-200">
            已收敛 · 剩 {state.convergedPapers.length} 篇，进入人工筛选
          </div>
          <ul className="mt-4 space-y-2">
            {state.convergedPapers.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-zinc-200"
              >
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/paper/${p.id}`}
                    className="line-clamp-2 text-sm text-zinc-900 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                  >
                    {p.title}
                  </Link>
                  <p className="mt-1 font-mono text-[11px] text-zinc-500">
                    {p.arxivId} · {p.published.slice(0, 10)}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                    {p.jcrQuartile && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700 ring-1 ring-sky-200">JCR {p.jcrQuartile}</span>}
                    {p.impactFactor && <span>JIF {p.impactFactor}{p.dataYear ? ` · LetPub ${p.dataYear}版` : ""}</span>}
                    {!p.jcrQuartile && !p.impactFactor && <span>期刊指标待补全或不适用</span>}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void setStatus(p.id, "kept")}
                  className="rounded-lg border border-emerald-600 bg-transparent px-3 py-1.5 text-xs text-emerald-700 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  入知识库
                </button>
                <button
                  type="button"
                  onClick={() => void setStatus(p.id, "dropped")}
                  className="rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-xs text-zinc-400 transition-colors hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                >
                  弃
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => void undo()}
              disabled={busy}
              className="rounded-lg border border-zinc-300 bg-transparent px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50"
            >
              撤销上一轮
            </button>
            <Link
              href="/knowledge"
              className="rounded-lg border border-sky-600 bg-transparent px-4 py-2 text-sm font-medium text-sky-700 transition-colors hover:bg-sky-50"
            >
              去知识库 →
            </Link>
          </div>
        </section>
      )}

      {/* 两半 */}
      {state && !state.converged && state.halves && (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void summarize()}
              disabled={summarizing}
              className="rounded-lg border border-sky-600 bg-transparent px-3 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              {summarizing ? "归纳中…" : "AI 归纳两半"}
            </button>
            <span className="text-xs text-zinc-400">
              依据 {mode === "live" ? "实时" : "离线"} 模式
            </span>
          </div>
          {summarizing && (
            <p className="mt-2 animate-pulse text-xs text-zinc-500">正在让模型归纳两半的主题…</p>
          )}
          {summaryError && (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200">
              归纳失败：{summaryError}
            </p>
          )}

          <section className="mt-4 grid gap-3 md:grid-cols-2">
            {state.halves.map((half) => {
              const isOut = outgoing && outgoing !== half.side;
              const isPicked = outgoing === half.side;
              const halfSum = summaries?.[half.side];
              return (
                <div
                  key={half.side}
                  className={`relative overflow-hidden rounded-2xl bg-white p-4 ring-1 ring-zinc-200 transition-all duration-200 ${
                    isOut ? "scale-[0.98] opacity-30" : ""
                  } ${isPicked ? "ring-2 ring-sky-400" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-zinc-500">这一半 · {half.ids.length} 篇</span>
                    <span className="font-mono text-[10px] text-zinc-400">{half.side}</span>
                  </div>

                  {halfSum && (
                    <div className="mt-3 rounded-lg bg-zinc-50 p-2.5">
                      {halfSum.source !== "heuristic" && halfSum.topic ? (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] text-sky-700">
                              {halfSum.topic}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ring-1 ${
                                SUMMARY_SOURCE_STYLE[halfSum.source]
                              }`}
                            >
                              {SUMMARY_SOURCE_LABEL[halfSum.source]}
                            </span>
                          </div>
                          {halfSum.summary && (
                            <p className="mt-1.5 text-xs leading-relaxed text-zinc-700">
                              {halfSum.summary}
                            </p>
                          )}
                          {halfSum.sampledCount < halfSum.halfCount && (
                            <p className="mt-1 text-[10px] text-zinc-400">
                              基于代表论文样本（{halfSum.sampledCount}/{halfSum.halfCount} 篇）
                            </p>
                          )}
                        </>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-zinc-500">
                            {halfSum.note ?? "模型不可用，以下为规则特征"}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ring-1 ${SUMMARY_SOURCE_STYLE.heuristic}`}
                          >
                            {SUMMARY_SOURCE_LABEL.heuristic}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {half.features.map((f) => (
                      <li
                        key={f}
                        className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-700"
                      >
                        {f}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 border-t border-zinc-200/70 pt-3">
                    <p className="text-[11px] uppercase tracking-wider text-zinc-400">代表作</p>
                    <ul className="mt-2 space-y-1.5">
                      {half.reps.map((r) => (
                        <li key={r.id} className="text-xs leading-snug text-zinc-500">
                          <span className="line-clamp-2">{r.title}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                            {r.jcrQuartile && <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-sky-700 ring-1 ring-sky-200">JCR {r.jcrQuartile}</span>}
                            {r.impactFactor && <span>JIF {r.impactFactor}{r.dataYear ? ` · LetPub ${r.dataYear}版` : ""}</span>}
                            {!r.jcrQuartile && !r.impactFactor && <span>指标待补全或不适用</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => void choose(half.side)}
                    disabled={busy}
                    className="mt-4 w-full rounded-lg border border-sky-600 bg-transparent px-3 py-2 text-sm font-medium text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-50"
                  >
                    更像这一半
                  </button>
                </div>
              );
            })}
          </section>

          <div className="mt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => void undo()}
              disabled={busy || !state.started}
              className="rounded-lg border border-zinc-300 bg-transparent px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40"
            >
              撤销上一轮
            </button>
            <span className="text-xs text-zinc-400">
              {state.history.length > 0
                ? `已做 ${state.history.length} 轮决策`
                : "这是第一轮"}
            </span>
          </div>
        </>
      )}

      {state && !state.converged && state.halves && state.halves[0].ids.length <= 1 && (
        <p className="mt-4 text-sm text-zinc-500">候选已很少，直接去人工筛选。</p>
      )}
    </main>
  );
}
