"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

interface Paper {
  id: number;
  arxivId: string;
  title: string;
  published: string;
  status: string;
}

export default function KnowledgePage() {
  const [papers, setPapers] = useState<Paper[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showDropped, setShowDropped] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fetchPapers = useCallback(async (): Promise<Paper[]> => {
    const res = await fetch("/api/papers");
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body.papers ?? [];
  }, []);

  const load = useCallback(async () => {
    try {
      setPapers(await fetchPapers());
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [fetchPapers]);

  useEffect(() => {
    let active = true;
    void fetchPapers()
      .then((papers) => {
        if (!active) return;
        setPapers(papers);
        setError(null);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchPapers]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const kept = useMemo(() => papers.filter((p) => p.status === "kept"), [papers]);
  const dropped = useMemo(() => papers.filter((p) => p.status === "dropped"), [papers]);

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function changeStatus(id: number, status: string) {
    try {
      const res = await fetch(`/api/papers/${id}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function exportAs(format: "json" | "md") {
    if (selected.size === 0) return;
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [...selected], format }),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `haizhou-${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setToast(`已导出 ${selected.size} 篇（${format.toUpperCase()}）`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 pb-28 sm:px-6 sm:py-12">
      <nav className="mb-6 flex items-center gap-2 text-sm">
        <Link
          href="/"
          className="rounded-md px-2 py-1 text-zinc-400 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          ← 返回
        </Link>
        <span className="text-zinc-700">/</span>
        <span className="text-zinc-700">知识库</span>
      </nav>

      <header className="border-b border-zinc-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">知识库</h1>
        <p className="mt-1 text-sm text-zinc-500">
          已入库 {kept.length} 篇 · 已弃 {dropped.length} 篇
        </p>
      </header>

      {error && (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </p>
      )}

      {loading && <p className="mt-6 animate-pulse text-sm text-zinc-500">加载中…</p>}

      {!loading && kept.length === 0 && (
        <div className="mt-10 rounded-xl border border-dashed border-zinc-200 px-6 py-12 text-center">
          <p className="text-sm text-zinc-400">知识库还是空的</p>
          <p className="mt-1 text-xs text-zinc-400">先去做一轮折半筛选，把收敛出的论文入库</p>
          <Link
            href="/halving"
            className="mt-4 inline-block rounded-lg border border-sky-600 bg-transparent px-4 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            去做一轮折半
          </Link>
        </div>
      )}

      {kept.length > 0 && (
        <ul className="mt-5 space-y-2">
          {kept.map((p) => (
            <li
              key={p.id}
              className={`flex items-start gap-3 rounded-xl px-4 py-3 ring-1 transition-colors ${
                selected.has(p.id)
                  ? "bg-sky-500/10 ring-sky-300"
                  : "bg-white ring-zinc-200 hover:bg-zinc-100"
              }`}
            >
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onChange={() => toggle(p.id)}
                className="mt-1 h-4 w-4 shrink-0 accent-sky-500"
                aria-label={`选择 ${p.title}`}
              />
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
                onClick={() => void changeStatus(p.id, "dropped")}
                className="shrink-0 rounded-lg px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-red-50 hover:text-red-700"
              >
                弃
              </button>
            </li>
          ))}
        </ul>
      )}

      {dropped.length > 0 && (
        <section className="mt-10">
          <button
            type="button"
            onClick={() => setShowDropped((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-sm text-zinc-400 transition-colors hover:text-zinc-800"
          >
            <span>已弃（{dropped.length}）</span>
            <span className="font-mono text-xs text-zinc-400">{showDropped ? "收起" : "展开"}</span>
          </button>
          {showDropped && (
            <ul className="mt-2 space-y-2">
              {dropped.map((p) => (
                <li
                  key={p.id}
                  className="flex items-start gap-3 rounded-xl bg-zinc-50 px-4 py-3 ring-1 ring-zinc-200"
                >
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm text-zinc-500">{p.title}</p>
                    <p className="mt-1 font-mono text-[11px] text-zinc-400">
                      {p.arxivId} · {p.published.slice(0, 10)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void changeStatus(p.id, "kept")}
                    className="shrink-0 rounded-lg bg-zinc-100 px-2 py-1 text-xs text-zinc-700 transition-colors hover:bg-emerald-600 hover:text-white"
                  >
                    恢复
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 浮动导出条 */}
      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-10 px-4">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-xl bg-white/95 px-4 py-3 shadow-lg ring-1 ring-zinc-200 backdrop-blur">
            <span className="text-sm text-zinc-800">已选 {selected.size} 篇</span>
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={() => void exportAs("json")}
                className="rounded-lg border border-sky-600 bg-transparent px-3 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                导出 JSON
              </button>
              <button
                type="button"
                onClick={() => void exportAs("md")}
                className="rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
              >
                导出 MD
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-24 left-1/2 z-20 -translate-x-1/2 rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}
