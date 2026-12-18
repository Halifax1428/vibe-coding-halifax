"use client";

import { useCallback, useSyncExternalStore } from "react";

export type LlmMode = "live" | "replay";

const KEY = "paperdaily:mode";
const EVENT = "paperdaily:mode-changed";

function read(): LlmMode {
  if (typeof window === "undefined") return "replay";
  const v = window.localStorage.getItem(KEY);
  return v === "live" ? "live" : "replay";
}

function subscribe(onStoreChange: () => void) {
  window.addEventListener(EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

/** 模式存在 localStorage，同标签页用自定义事件同步，跨标签页用 storage 事件 */
export function useMode(): [LlmMode, (m: LlmMode) => void] {
  const mode = useSyncExternalStore(subscribe, read, () => "replay" as const);

  const update = useCallback((m: LlmMode) => {
    window.localStorage.setItem(KEY, m);
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [mode, update];
}
