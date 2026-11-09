"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

interface Rep {
  id: number;
  arxivId: string;
  title: string;
  published: string;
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

export default function HalvingPage() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [outgoing, setOutgoing] = useState<"A" | "B" | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/halving");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setState(body);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function choose(side: "A" | "B") {
    if (busy) return;
    setBusy(true);
    setOutgoing(side);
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
          <section className="mt-6 grid gap-3 md:grid-cols-2">
            {state.halves.map((half) => {
              const isOut = outgoing && outgoing !== half.side;
              const isPicked = outgoing === half.side;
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
                        <li key={r.id} className="line-clamp-2 text-xs leading-snug text-zinc-400">
                          {r.title}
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
