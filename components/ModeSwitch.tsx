"use client";

import { useEffect, useState } from "react";
import { useMode } from "@/lib/useMode";

/**
 * 模式选择器：让"有 Key 实时调用"与"断网离线"在界面上直接可选。
 * live    → 真调模型（需要 .env 里有 LLM_API_KEY）
 * replay  → 零外部请求，读缓存/规则分，断网也能跑
 */
export function ModeSwitch({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useMode();
  const [configured, setConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/score")
      .then((r) => r.json())
      .then((b: { configured?: boolean }) => {
        if (alive) setConfigured(Boolean(b.configured));
      })
      .catch(() => {
        if (alive) setConfigured(null);
      });
    return () => {
      alive = false;
    };
  }, []);

  const base =
    "rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded-full bg-zinc-900/70 p-1 ring-1 ring-zinc-800">
        <button
          type="button"
          onClick={() => setMode("live")}
          aria-pressed={mode === "live"}
          className={`${base} ${
            mode === "live"
              ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          实时 · 有 Key
        </button>
        <button
          type="button"
          onClick={() => setMode("replay")}
          aria-pressed={mode === "replay"}
          className={`${base} ${
            mode === "replay"
              ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          离线 · 断网可用
        </button>
      </div>

      {!compact && configured === false && mode === "live" && (
        <span className="text-[11px] text-amber-400/90">
          .env 里还没填 LLM_API_KEY，会降级为规则打分
        </span>
      )}
    </div>
  );
}
