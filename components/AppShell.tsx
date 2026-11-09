"use client";

import { useState } from "react";
import { ChatPanel } from "./ChatPanel";

/**
 * 左右分栏外壳：
 *   左：现有页面（列表 / 折半 / 知识库 / 画像）
 *   右：AI 对话面板，能按你的需求切换左侧
 * 窄屏时右栏收成一个悬浮按钮，点开变抽屉，避免挤压主内容。
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false);

  return (
    <div className="flex min-h-screen bg-zinc-50">
      <div className="min-w-0 flex-1">{children}</div>

      {/* 桌面：固定右栏 */}
      <aside className="sticky top-0 hidden h-screen w-[380px] shrink-0 border-l border-zinc-200 bg-white lg:block">
        <ChatPanel />
      </aside>

      {/* 窄屏：悬浮按钮 + 抽屉 */}
      <button
        type="button"
        onClick={() => setDrawer(true)}
        className="fixed bottom-5 right-5 z-30 rounded-full border border-sky-600 bg-white px-4 py-3 text-sm font-medium text-sky-700 shadow-lg lg:hidden"
      >
        AI 助手
      </button>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="关闭"
            onClick={() => setDrawer(false)}
            className="absolute inset-0 bg-zinc-900/20"
          />
          <div className="absolute inset-y-0 right-0 w-[88%] max-w-[380px] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2">
              <span className="text-xs text-zinc-500">AI 助手</span>
              <button
                type="button"
                onClick={() => setDrawer(false)}
                className="rounded px-2 py-1 text-xs text-zinc-500 hover:text-zinc-900"
              >
                关闭
              </button>
            </div>
            <div className="h-[calc(100%-41px)]">
              <ChatPanel />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
