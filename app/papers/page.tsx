"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ModeSwitch } from "@/components/ModeSwitch";
import { useMode } from "@/lib/useMode";

interface Paper {
  id: number;
  arxivId: string;
  title: string;
  published: string;
  status: string;
}

interface ApiData {
  mode: "replay" | "live";
  count: number;
  stats: Record<string, number>;
  papers: Paper[];
}

const STATUS_STYLE: Record<string, string> = {
  inbox: "bg-zinc-100 text-zinc-700 ring-zinc-500/25",
  shortlisted: "bg-sky-50 text-sky-700 ring-sky-200",
  kept: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  dropped: "bg-red-50 text-red-700/80 ring-red-500/25",
};

const STATUS_LABEL: Record<string, string> = {
  inbox: "待读",
  shortlisted: "候选",
  kept: "已入库",
  dropped: "已弃",
};

export default function PapersPage() {
  const [data, setData] = useState<ApiData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [mode] = useMode();
  const [fetching, setFetching] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function refresh() {
    if (fetching) return;
    setFetching(true);
    try {
      const res = await fetch("/api/fetch-arxiv", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setToast(
        body.added > 0
          ? `新增 ${body.added} 篇（共 ${body.total} 篇，来源：${body.source === "live" ? "Live" : "快照"}）`
          : `没有新论文（共 ${body.total} 篇）`,
      );
      const listRes = await fetch("/api/papers");
      const listBody = await listRes.json();
      if (listRes.ok) setData(listBody);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  }

  async function enrich() {
    if (fetching) return;
    setFetching(true);
    try {
      const res = await fetch("/api/enrich", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, limit: 8 }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setToast(body.note ?? `已补全 ${body.updated}/${body.checked} 篇`);
      const listRes = await fetch("/api/papers");
      const listBody = await listRes.json();
      if (listRes.ok) setData(listBody);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let alive = true;
    fetch("/api/papers")
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (alive) setData(body);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const papers = useMemo(() => {
    const list = data?.papers ?? [];
    const k = keyword.trim().toLowerCase();
    if (!k) return list;
    return list.filter(
      (p) => p.title.toLowerCase().includes(k) || p.arxivId.toLowerCase().includes(k),
    );
  }, [data, keyword]);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="mb-6 flex items-center gap-2 text-sm">
        <Link
          href="/"
          className="rounded-md px-2 py-1 text-zinc-400 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          ← 返回
        </Link>
        <span className="text-zinc-700">/</span>
        <span className="text-zinc-700">全部论文</span>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-zinc-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">全部论文</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {loading ? "读取中…" : error ? "读取失败" : `共 ${data?.count ?? 0} 篇，来自 arXiv`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeSwitch compact />
          <button
            type="button"
            onClick={() => void enrich()}
            disabled={fetching}
            className="rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          >
            补全 venue
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={fetching}
            className="rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {fetching ? "抓取中…" : "刷新"}
          </button>
        </div>
      </header>

      <div className="mt-4">
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="按标题或 arXiv 编号过滤…"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 placeholder:text-zinc-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
        />
      </div>

      {loading && (
        <ul className="mt-5 space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="h-20 animate-pulse rounded-xl bg-zinc-100" />
          ))}
        </ul>
      )}

      {error && (
        <div className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          读取失败：{error}
          <span className="ml-2 text-red-400/70">
            （先在终端运行 <code className="font-mono">npm run seed</code>）
          </span>
        </div>
      )}

      {!loading && !error && papers.length === 0 && (
        <div className="mt-10 rounded-xl border border-dashed border-zinc-200 px-6 py-12 text-center">
          <p className="text-sm text-zinc-400">还没有论文</p>
          <p className="mt-1 text-xs text-zinc-400">点右上角「刷新」抓取，或先运行 npm run seed</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg border border-sky-600 bg-transparent px-4 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            重新加载
          </button>
        </div>
      )}

      {!loading && !error && papers.length > 0 && (
        <ul className="mt-5 space-y-2">
          {papers.map((p) => (
            <li key={p.id}>
              <Link
                href={`/paper/${p.id}`}
                className="block rounded-xl bg-white px-4 py-3 ring-1 ring-zinc-200 transition-colors hover:bg-zinc-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <div className="flex items-start gap-3">
                  <p className="line-clamp-2 flex-1 text-sm leading-snug text-zinc-900">{p.title}</p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ring-1 ${
                      STATUS_STYLE[p.status] ?? STATUS_STYLE.inbox
                    }`}
                  >
                    {STATUS_LABEL[p.status] ?? p.status}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-zinc-500">
                  {p.arxivId} · {p.published.slice(0, 10)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {toast && (
        <div className="fixed bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}
