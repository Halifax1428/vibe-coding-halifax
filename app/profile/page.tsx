"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ModeSwitch } from "@/components/ModeSwitch";

interface Tag {
  tag: string;
  weight: number;
}

interface Exploration {
  id: number;
  arxivId: string;
  title: string;
  published: string;
  match: number;
}

interface ProfileData {
  tags: Tag[];
  origin: string;
  updatedAt: string | null;
  decisions: number;
  exploration: Exploration[];
  canDerive: boolean;
}

const PRESET = [
  "facade", "segmentation", "building", "aerial", "street",
  "urban", "benchmark", "dataset", "diffusion", "transformer",
];

const ORIGIN_LABEL: Record<string, string> = {
  derived: "从你的折半选择中提炼",
  manual: "已手动调整",
  bootstrap: "冷启动标签",
};

export default function ProfilePage() {
  const [data, setData] = useState<ProfileData | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fetchProfile = useCallback(async (): Promise<ProfileData> => {
    const res = await fetch("/api/profile");
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body as ProfileData;
  }, []);

  const load = useCallback(async () => {
    try {
      const body = await fetchProfile();
      setData(body);
      setTags(body.tags ?? []);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [fetchProfile]);

  useEffect(() => {
    let active = true;
    void fetchProfile()
      .then((body) => {
        if (!active) return;
        setData(body);
        setTags(body.tags ?? []);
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
  }, [fetchProfile]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  async function bootstrap(list: string[]) {
    if (list.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/profile/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tags: list }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setToast("初始画像已生成");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    if (tags.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tags }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setToast("画像已保存");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  function removeTag(tag: string) {
    setTags((prev) => prev.filter((t) => t.tag !== tag));
  }

  function bump(tag: string, delta: number) {
    setTags((prev) =>
      prev.map((t) =>
        t.tag === tag ? { ...t, weight: Math.max(5, Math.min(100, t.weight + delta)) } : t,
      ),
    );
  }

  const coldStart = !loading && tags.length === 0;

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
        <span className="text-zinc-700">偏好画像</span>
      </nav>

      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">偏好画像</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {loading
              ? "读取中…"
              : data
                ? `${ORIGIN_LABEL[data.origin] ?? data.origin} · 已记录 ${data.decisions} 轮决策`
                : "读取失败"}
          </p>
        </div>
        <ModeSwitch compact />
      </header>

      {error && (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </p>
      )}

      {/* 冷启动 */}
      {coldStart && (
        <section className="mt-8 rounded-xl bg-white p-5 ring-1 ring-zinc-200">
          <h2 className="text-sm font-medium text-zinc-800">还没有画像，先选几个兴趣词</h2>
          <p className="mt-1 text-xs text-zinc-500">选 3–5 个即可，之后每做一轮折半都会自动修正。</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {PRESET.map((w) => {
              const on = picked.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() =>
                    setPicked((prev) => (on ? prev.filter((x) => x !== w) : [...prev, w]))
                  }
                  className={`rounded-full px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    on
                      ? "bg-sky-100 text-sky-700 ring-1 ring-sky-300"
                      : "bg-zinc-100 text-zinc-400 hover:text-zinc-800"
                  }`}
                >
                  {w}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex gap-2">
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="自定义词，回车添加"
              className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-800 placeholder:text-zinc-400 focus:border-sky-500 focus:outline-none"
              onKeyDown={(e) => {
                if (e.key === "Enter" && custom.trim()) {
                  setPicked((prev) => [...new Set([...prev, custom.trim().toLowerCase()])]);
                  setCustom("");
                }
              }}
            />
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => void bootstrap(picked)}
              disabled={picked.length === 0 || saving}
              className="rounded-lg border border-sky-600 bg-transparent px-4 py-2 text-sm font-medium text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-40"
            >
              生成初始画像（{picked.length}）
            </button>
            <Link href="/halving" className="text-xs text-zinc-500 hover:text-zinc-700">
              跳过，直接去折半 →
            </Link>
          </div>
        </section>
      )}

      {/* 画像 */}
      {!loading && tags.length > 0 && (
        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-zinc-800">当前画像（{tags.length} 个标签）</h2>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="rounded-lg border border-sky-600 bg-transparent px-3 py-1.5 text-xs text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50"
            >
              {saving ? "保存中…" : "保存修改"}
            </button>
          </div>

          <ul className="mt-4 space-y-2">
            {tags.map((t) => (
              <li key={t.tag} className="flex items-center gap-3 rounded-lg bg-white px-3 py-2">
                <span className="w-28 shrink-0 truncate font-mono text-xs text-zinc-700">{t.tag}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all duration-300"
                    style={{ width: `${t.weight}%` }}
                  />
                </div>
                <span className="w-8 text-right font-mono text-[11px] text-zinc-500">{t.weight}</span>
                <button
                  type="button"
                  onClick={() => bump(t.tag, -10)}
                  aria-label={`降低 ${t.tag} 权重`}
                  className="rounded px-1 text-xs text-zinc-500 hover:text-zinc-800"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => bump(t.tag, 10)}
                  aria-label={`提高 ${t.tag} 权重`}
                  className="rounded px-1 text-xs text-zinc-500 hover:text-zinc-800"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => removeTag(t.tag)}
                  aria-label={`删除 ${t.tag}`}
                  className="rounded px-1 text-xs text-zinc-400 hover:text-red-400"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 探索通道 */}
      {data && data.exploration.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-medium text-zinc-800">
            探索推荐 <span className="ml-1 text-xs font-normal text-zinc-500">20% · 故意不按你的偏好</span>
          </h2>
          <p className="mt-1 text-xs text-zinc-500">折半只做利用，这一块负责防止你困在自己的信息茧房里。</p>
          <ul className="mt-3 space-y-2">
            {data.exploration.map((p) => (
              <li key={p.id} className="rounded-xl bg-white px-4 py-3 ring-1 ring-zinc-200">
                <Link
                  href={`/paper/${p.id}`}
                  className="line-clamp-2 text-sm text-zinc-800 hover:text-sky-700"
                >
                  {p.title}
                </Link>
                <p className="mt-1 font-mono text-[11px] text-zinc-500">
                  {p.arxivId} · 与画像匹配度 {p.match}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}
