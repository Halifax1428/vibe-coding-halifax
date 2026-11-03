"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ModeSwitch } from "@/components/ModeSwitch";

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

interface Dash {
  todayNew: number;
  backlog: number;
  kept: number;
  total: number;
  suggested: { id: number; arxivId: string; title: string; relevance: number | null }[];
}

const SLICES = [
  { id: "S1", name: "数据地基：Paper 类型 + node:sqlite + 种子数据", hours: 3, status: "done" },
  { id: "S2", name: "列表页 + 详情页", hours: 3, status: "done" },
  { id: "S3", name: "抓 arXiv 入库（inbox）", hours: 5, status: "done" },
  { id: "S4", name: "LLM 统一封装 + 双模式打分", hours: 5, status: "done" },
  { id: "S5", name: "折半筛选（80/20 分组 + 可撤销）", hours: 8, status: "done" },
  { id: "S6", name: "偏好画像（从决策历史提炼，可编辑）", hours: 5, status: "done" },
  { id: "S7", name: "OpenAlex 权威补全", hours: 3, status: "done" },
  { id: "S8", name: "状态机 + 知识库", hours: 5, status: "done" },
  { id: "S9", name: "导出（JSON / Markdown）", hours: 3, status: "done" },
  { id: "S10", name: "今日看板（新增 / 积压 / 建议）", hours: 3, status: "done" },
  { id: "S11", name: "定时刷新（V1.5）", hours: 4, status: "optional" },
] as const;

const STATUS_STYLE: Record<string, string> = {
  done: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30",
  doing: "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30",
  todo: "bg-zinc-500/10 text-zinc-400 ring-1 ring-zinc-500/20",
  optional: "bg-amber-500/10 text-amber-300/80 ring-1 ring-amber-500/20",
};

const STATUS_LABEL: Record<string, string> = {
  done: "已完成",
  doing: "进行中",
  todo: "待做",
  optional: "可砍",
};

export default function Home() {
  const [data, setData] = useState<ApiData | null>(null);
  const [dash, setDash] = useState<Dash | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((b: Dash) => {
        if (alive && !("error" in b)) setDash(b);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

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

  const doneHours = SLICES.filter((s) => s.status === "done").reduce((a, s) => a + s.hours, 0);
  const totalHours = SLICES.reduce((a, s) => a + s.hours, 0);

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-100">PaperDaily</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            你的领域一周只来 2 篇论文，但你积压了 87 篇没读。三轮折半，告诉你今天该读哪 5 篇。
          </p>
          <div className="mt-3">
            <ModeSwitch />
          </div>
        </div>
        {data && (
          <div className="flex flex-wrap gap-2">
            <Link
              href="/halving"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              开始折半筛选
            </Link>
            <Link
              href="/papers"
              className="rounded-lg bg-zinc-800 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
            >
              全部论文
            </Link>
            <Link
              href="/knowledge"
              className="rounded-lg bg-zinc-800 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
            >
              知识库
            </Link>
            <Link
              href="/profile"
              className="rounded-lg bg-zinc-800 px-4 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
            >
              偏好画像
            </Link>
          </div>
        )}
        {data && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              data.mode === "replay"
                ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
                : "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
            }`}
          >
            {data.mode === "replay" ? "REPLAY · 离线快照" : "LIVE · 实时"}
          </span>
        )}
      </header>

      <section className="mt-8">
        <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">数据状态</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="论文总数" value={loading ? "…" : error ? "—" : String(data?.count ?? 0)} />
          <Stat label="待读 inbox" value={loading || error ? "…" : String(data?.stats?.inbox ?? 0)} />
          <Stat label="已入库 kept" value={loading || error ? "…" : String(data?.stats?.kept ?? 0)} />
          <Stat label="切片进度" value={`${doneHours}/${totalHours}h`} />
        </div>
        {error && (
          <p className="mt-3 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-300 ring-1 ring-red-500/30">
            数据加载失败：{error}
            <span className="ml-2 text-red-400/70">
              （先运行 <code className="font-mono">npm run seed</code>）
            </span>
          </p>
        )}
        {loading && !error && (
          <p className="mt-3 animate-pulse text-sm text-zinc-500">正在读取本地数据库…</p>
        )}
      </section>

      {/* 今日看板 */}
      {dash && (
        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">今日</h2>
            <span className="text-xs text-zinc-600">
              积压 {dash.backlog} 篇 · 已入库 {dash.kept} 篇
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="今日新增" value={String(dash.todayNew)} />
            <Stat label="待读积压" value={String(dash.backlog)} />
            <Stat label="已入库" value={String(dash.kept)} />
          </div>

          {dash.suggested.length > 0 && (
            <>
              <h3 className="mt-6 text-xs font-medium uppercase tracking-wider text-zinc-500">
                今日建议读这 {dash.suggested.length} 篇
              </h3>
              <ul className="mt-2 space-y-2">
                {dash.suggested.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center gap-3 rounded-lg bg-zinc-900/40 px-4 py-2.5 ring-1 ring-zinc-800/70 transition-colors hover:bg-zinc-800/60"
                  >
                    <Link
                      href={`/paper/${p.id}`}
                      className="line-clamp-2 flex-1 text-sm text-zinc-200 hover:text-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                    >
                      {p.title}
                    </Link>
                    <span className="shrink-0 font-mono text-xs text-zinc-500">
                      {p.relevance ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">
          子项目清单（S1–S11）
        </h2>
        <ul className="mt-3 divide-y divide-zinc-800/70 overflow-hidden rounded-xl ring-1 ring-zinc-800">
          {SLICES.map((s) => (
            <li
              key={s.id}
              className="flex items-center gap-4 bg-zinc-900/40 px-4 py-3 transition-colors hover:bg-zinc-900/70"
            >
              <span className="w-10 font-mono text-xs text-zinc-500">{s.id}</span>
              <span className="flex-1 text-sm text-zinc-200">{s.name}</span>
              <span className="font-mono text-xs text-zinc-600">{s.hours}h</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STATUS_STYLE[s.status]}`}
              >
                {STATUS_LABEL[s.status]}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-medium uppercase tracking-wider text-zinc-500">
          种子数据（最新 5 篇）
        </h2>
        {loading && !error && (
          <div className="mt-3 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-zinc-800/40" />
            ))}
          </div>
        )}
        {!loading && !error && data && (
          <ul className="mt-3 space-y-2">
            {data.papers.slice(0, 5).map((p) => (
              <li
                key={p.id}
                className="rounded-lg bg-zinc-900/40 px-4 py-3 ring-1 ring-zinc-800/70"
              >
                <p className="text-sm leading-snug text-zinc-200">{p.title}</p>
                <p className="mt-1 font-mono text-[11px] text-zinc-500">
                  {p.arxivId} · {p.published.slice(0, 10)} · {p.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-12 border-t border-zinc-800 pt-6 text-xs text-zinc-600">
        数据源 arXiv + OpenAlex · 存储 node:sqlite · 当前切片 S1 已完成
      </footer>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-zinc-900/40 px-4 py-3 ring-1 ring-zinc-800/70">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 font-mono text-xl text-zinc-100">{value}</p>
    </div>
  );
}
