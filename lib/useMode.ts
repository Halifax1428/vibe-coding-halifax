"use client";

import { useCallback, useEffect, useState } from "react";

export type LlmMode = "live" | "replay";

const KEY = "paperdaily:mode";
const EVENT = "paperdaily:mode-changed";

function read(): LlmMode {
  if (typeof window === "undefined") return "replay";
  const v = window.localStorage.getItem(KEY);
  return v === "live" ? "live" : "replay";
}

/** 模式存在 localStorage，同标签页用自定义事件同步，跨标签页用 storage 事件 */
export function useMode(): [LlmMode, (m: LlmMode) => void] {
  const [mode, setMode] = useState<LlmMode>("replay");

  useEffect(() => {
    setMode(read());
    const sync = () => setMode(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const update = useCallback((m: LlmMode) => {
    window.localStorage.setItem(KEY, m);
    window.dispatchEvent(new Event(EVENT));
    setMode(m);
  }, []);

  return [mode, update];
}
