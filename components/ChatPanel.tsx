"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMode } from "@/lib/useMode";

interface ChatCard {
  label: string;
  value: string;
}

interface Reply {
  reply: string;
  action: { type: "navigate"; path: string } | { type: "none" };
  cards: ChatCard[];
  source: "live" | "cache" | "heuristic";
  note?: string;
}

interface Msg {
  role: "user" | "assistant";
  content: string;
  cards?: ChatCard[];
  source?: Reply["source"];
  note?: string;
}

const CHIPS = ["今天该读什么", "开始折半筛选", "看看知识库", "我的偏好画像"];

const SOURCE_LABEL: Record<Reply["source"], string> = {
  live: "模型",
  cache: "缓存",
  heuristic: "规则",
};

async function readEventStream(
  response: Response,
  onEvent: (event: string, data: unknown) => void,
): Promise<void> {
  if (!response.ok) {
    const body = (await response.json()) as { error?: string };
    throw new Error(body.error ?? `HTTP ${response.status}`);
  }
  if (!response.body) throw new Error("浏览器未收到流式响应");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let event = "message";
  let data = "";
  const dispatch = () => {
    if (data) onEvent(event, JSON.parse(data) as unknown);
    event = "message";
    data = "";
  };
  while (true) {
    const { done, value } = await reader.read();
    pending += decoder.decode(value, { stream: !done });
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";
    for (const line of lines) {
      if (!line) dispatch();
      else if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (done) break;
  }
  if (pending.startsWith("data:")) data += pending.slice(5).trim();
  dispatch();
}

export function ChatPanel() {
  const router = useRouter();
  const [mode] = useMode();
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content: "说一句你想做什么，我会切到对应页面。比如“开始折半筛选”。",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState("");
  const [stages, setStages] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => requestRef.current?.abort(), [mode]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy, stages, streamingText]);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;

    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setError(null);
    setStreamingText("");
    setStages([]);
    const controller = new AbortController();
    requestRef.current = controller;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode,
          messages: next.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: controller.signal,
      });
      let reply: Reply | null = null;
      await readEventStream(res, (event, data) => {
        if (event === "stage") {
          setStages((current) => [...current, (data as { label: string }).label]);
        } else if (event === "delta") {
          setStreamingText((current) => current + (data as { text: string }).text);
        } else if (event === "result") {
          reply = data as Reply;
        } else if (event === "error") {
          throw new Error((data as { error: string }).error);
        }
      });
      if (!reply) throw new Error("流式响应结束，但没有收到聊天结果");
      const completedReply = reply as Reply;
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: completedReply.reply,
          cards: completedReply.cards,
          source: completedReply.source,
          note: completedReply.note,
        },
      ]);
      setStreamingText("");
      if (completedReply.action.type === "navigate") router.push(completedReply.action.path);
    } catch (e: unknown) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setBusy(false);
      requestRef.current = null;
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-zinc-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-900">AI 助手</h2>
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600">
            {mode === "live" ? "实时" : "离线"}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-zinc-500">说需求，我来切换左侧界面</p>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                m.role === "user"
                  ? "border border-sky-300 bg-transparent text-sky-800"
                  : "bg-zinc-100 text-zinc-800"
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.cards && m.cards.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.cards.map((c) => (
                    <span
                      key={c.label}
                      className="rounded-md border border-zinc-300 bg-white px-2 py-0.5 text-[11px] text-zinc-700"
                    >
                      {c.label} <span className="font-mono text-zinc-900">{c.value}</span>
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-1 flex items-center gap-2">
                {m.source && (
                  <span className="text-[10px] text-zinc-400">来源：{SOURCE_LABEL[m.source]}</span>
                )}
                {m.note && <span className="text-[10px] text-amber-700">{m.note}</span>}
              </div>
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-zinc-100 px-3 py-2 text-sm text-zinc-500">
              {streamingText ? (
                <p className="whitespace-pre-wrap text-zinc-800" aria-live="polite">{streamingText}<span className="animate-pulse">▍</span></p>
              ) : (
                <div aria-live="polite">
                  {stages.map((stage, index) => (
                    <p key={`${index}-${stage}`} className={index === stages.length - 1 ? "animate-pulse" : ""}>
                      {index === stages.length - 1 ? "● " : "✓ "}{stage}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}
      </div>

      <div className="border-t border-zinc-200 px-3 py-2">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => void send(c)}
              disabled={busy}
              className="rounded-full border border-zinc-300 bg-transparent px-2.5 py-1 text-[11px] text-zinc-600 transition-colors hover:border-sky-400 hover:text-sky-700 disabled:opacity-50"
            >
              {c}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="说出你的需求…"
            className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
          />
          <button
            type="submit"
            disabled={busy || input.trim().length === 0}
            className="rounded-lg border border-sky-600 bg-transparent px-3 py-2 text-sm font-medium text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-40"
          >
            发送
          </button>
        </form>
      </div>
    </div>
  );
}
