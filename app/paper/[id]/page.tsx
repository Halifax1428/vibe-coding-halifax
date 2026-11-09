import Link from "next/link";
import { notFound } from "next/navigation";
import { ScorePanel } from "@/components/ScorePanel";
import { getDb } from "@/lib/db";

interface Row {
  id: number;
  arxiv_id: string;
  title: string;
  abstract: string;
  published: string;
  authors: string;
  status: string;
  venue: string | null;
  cited_by: number | null;
  comment: string | null;
  code_url: string | null;
  has_code: number | null;
}

const STATUS_LABEL: Record<string, string> = {
  inbox: "待读",
  shortlisted: "候选",
  kept: "已入库",
  dropped: "已弃",
};

/**
 * 注意：这里不用 <Suspense> 包住取数。
 * 原因是 notFound() 一旦在流式渲染开始后触发，HTTP 状态码会是 200 而不是 404。
 * 先 await params、查库、判断存在性，再返回 JSX，才能拿到正确的 404。
 *
 * 代价：Next 16 在 cacheComponents 下会把"在 Suspense 外读 params"报成
 * "Blocking Route / encountered runtime data during prerendering"。
 * 官方给了三个选项：stream（包 Suspense，但会丢 404）、cache、block。
 * 这里选 block —— 本路由就是需要阻塞渲染才能判定存在性。
 */
export const instant = false;

export default async function PaperPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const numericId = Number(id);

  if (!Number.isInteger(numericId) || numericId <= 0) notFound();

  const db = getDb();
  const row = db.prepare("SELECT * FROM papers WHERE id = ?").get(numericId) as Row | undefined;

  if (!row) notFound();

  const authors: string[] = JSON.parse(row.authors || "[]");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="mb-6 flex items-center gap-2 text-sm">
        <Link
          href="/papers"
          className="rounded-md px-2 py-1 text-zinc-400 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          ← 全部论文
        </Link>
      </nav>

      <article>
        <h1 className="text-2xl font-semibold leading-snug tracking-tight text-zinc-900">
          {row.title}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-700">
            {STATUS_LABEL[row.status] ?? row.status}
          </span>
          <span className="font-mono text-zinc-500">{row.arxiv_id}</span>
          <span className="text-zinc-400">·</span>
          <span className="text-zinc-400">{row.published.slice(0, 10)}</span>
          {row.venue && (
            <>
              <span className="text-zinc-400">·</span>
              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700 ring-1 ring-sky-200">
                {row.venue}
              </span>
            </>
          )}
          {typeof row.cited_by === "number" && (
            <>
              <span className="text-zinc-400">·</span>
              <span className="text-zinc-400">引用 {row.cited_by}</span>
            </>
          )}
        </div>

        {authors.length > 0 && (
          <p className="mt-4 text-sm leading-relaxed text-zinc-400">{authors.join("，")}</p>
        )}

        {row.comment && (
          <p className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
            <span className="text-zinc-500">arXiv comment：</span>
            {row.comment}
          </p>
        )}

        <section className="mt-8">
          <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-500">摘要</h2>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-zinc-700">{row.abstract}</p>
        </section>

        <ScorePanel paperId={row.id} />

        <footer className="mt-10 space-y-2 border-t border-zinc-200 pt-4">
          <div>
            <a
              href={`https://arxiv.org/abs/${row.arxiv_id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-sky-700 transition-colors hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              在 arXiv 查看原文 ↗
            </a>
          </div>

          {row.has_code === 1 && row.code_url ? (
            <div>
              <a
                href={row.code_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-emerald-700 transition-colors hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                公开代码库 ↗
              </a>
              <span className="ml-2 font-mono text-[11px] text-zinc-500">{row.code_url}</span>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">未在摘要或 comment 中发现公开代码库链接。</p>
          )}

          <div>
            <a
              href={`https://scholar.google.com/scholar?q=${encodeURIComponent(row.title)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-zinc-600 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
            >
              在 Google Scholar 搜索这篇 ↗
            </a>
            <span className="ml-2 text-[11px] text-zinc-400">
              （Scholar 无公开 API，只能跳转，不能作为数据源）
            </span>
          </div>
        </footer>
      </article>
    </main>
  );
}
