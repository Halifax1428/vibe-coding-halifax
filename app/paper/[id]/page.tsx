import { createHash } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScorePanel } from "@/components/ScorePanel";
import { getDb } from "@/lib/db";
import { publicationVenuesMatch } from "@/lib/publication";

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

interface CrossrefMetadata {
  titleMatched?: boolean;
  doi?: string | null;
  venue?: string | null;
  type?: string | null;
  issn?: string[];
  publisher?: string | null;
  year?: number | null;
}

interface OpenAlexMetadata {
  titleMatched?: boolean;
  venue?: string | null;
  citedBy?: number | null;
  paperOaStatus?: string | null;
  paperIsOa?: boolean | null;
  journalIsOa?: boolean | null;
}

interface LetPubMetadata {
  matched?: boolean;
  journalName?: string | null;
  issn?: string | null;
  impactFactor?: number | null;
  impactFactorLabel?: string | null;
  jcrQuartile?: string | null;
  scie?: boolean | null;
  journalOa?: "yes" | "hybrid" | "no" | null;
  dataYear?: string | null;
  journalUrl?: string | null;
  status?: string;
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
  const titleHash = createHash("sha256").update(row.title).digest("hex");
  const crossrefSnapshot = db
    .prepare(
      "SELECT response FROM fetch_snapshots WHERE source = 'crossref' AND query_hash = ? ORDER BY id DESC LIMIT 1",
    )
    .get(titleHash) as { response: string } | undefined;
  const openAlexSnapshot = db
    .prepare(
      "SELECT response FROM fetch_snapshots WHERE source = 'openalex' AND query_hash = ? ORDER BY id DESC LIMIT 1",
    )
    .get(titleHash) as { response: string } | undefined;
  const letPubSnapshot = db
    .prepare(
      "SELECT response FROM fetch_snapshots WHERE source = 'letpub' AND query_hash = ? ORDER BY id DESC LIMIT 1",
    )
    .get(titleHash) as { response: string } | undefined;
  let publication: CrossrefMetadata | null = null;
  let openAlexPublication: OpenAlexMetadata | null = null;
  let letPub: LetPubMetadata | null = null;
  try {
    if (crossrefSnapshot) publication = JSON.parse(crossrefSnapshot.response) as CrossrefMetadata;
  } catch {
    publication = null;
  }
  try {
    if (openAlexSnapshot) openAlexPublication = JSON.parse(openAlexSnapshot.response) as OpenAlexMetadata;
  } catch {
    openAlexPublication = null;
  }
  try {
    if (letPubSnapshot) letPub = JSON.parse(letPubSnapshot.response) as LetPubMetadata;
  } catch {
    letPub = null;
  }
  if (!publication?.titleMatched) publication = null;
  if (!openAlexPublication?.titleMatched) openAlexPublication = null;
  const isJournal = publication?.type === "journal-article";
  const letPubVenue = publication?.venue ?? row.venue;
  const sourceConflict =
    !!publication?.venue &&
    !!openAlexPublication?.venue &&
    !publicationVenuesMatch(publication.venue, openAlexPublication.venue);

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

        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-medium text-zinc-900">出版来源与指标</h2>
          {publication ? (
            <div className="mt-3 space-y-2 text-sm text-zinc-600">
              <p>
                Crossref 精确标题匹配（唯一期刊/会议候选）
                {publication.type ? ` · ${publication.type}` : ""}
                {publication.year ? ` · ${publication.year}` : ""}
              </p>
              {publication.venue && <p>出版来源：{publication.venue}</p>}
              {openAlexPublication?.venue && (
                <p>OpenAlex 来源：{openAlexPublication.venue}</p>
              )}
              {publication.doi && (
                <p>
                  DOI：
                  <a
                    href={`https://doi.org/${encodeURIComponent(publication.doi)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-sky-700 hover:text-sky-800"
                  >
                    {publication.doi} ↗
                  </a>
                </p>
              )}
              {publication.issn?.length ? <p>ISSN：{publication.issn.join(" · ")}</p> : null}
              {publication.publisher && <p>出版社：{publication.publisher}</p>}
            </div>
          ) : (
            <p className="mt-2 text-sm text-zinc-500">Crossref 暂无精确匹配记录；不据此推断论文质量。</p>
          )}
          {sourceConflict && (
            <p className="mt-2 text-xs text-amber-700">
              Crossref 与 OpenAlex 来源不一致；未自动写入任一来源，请人工核验。
            </p>
          )}
          {isJournal ? (
            <div className="mt-3 rounded-lg bg-zinc-50 p-3 text-xs text-zinc-600">
              <p className="font-medium text-zinc-800">LetPub 期刊指标（展示数据，需人工核对）</p>
              {letPub?.matched ? (
                <div className="mt-2 space-y-1">
                  <p>匹配期刊：{letPub.journalName ?? letPubVenue ?? "—"}{letPub.issn ? ` · ISSN ${letPub.issn}` : ""}</p>
                  <p>JIF：{letPub.impactFactorLabel ?? "未提供"}{letPub.dataYear ? `（LetPub ${letPub.dataYear}版；不代表指标统计年份）` : ""}</p>
                  <p>JCR 分区：{letPub.jcrQuartile ?? "未提供"}{letPub.dataYear ? `（LetPub ${letPub.dataYear}版）` : ""} · SCIE：{letPub.scie === null ? "未知" : letPub.scie ? "是" : "否"}</p>
                  <p>期刊 OA：{letPub.journalOa === "yes" ? "是" : letPub.journalOa === "hybrid" ? "混合 OA" : letPub.journalOa === "no" ? "否" : "未知"}</p>
                </div>
              ) : (
                <p className="mt-1">尚无可展示的 ISSN 精确匹配结果；可在 LetPub 手动核对。</p>
              )}
              {openAlexPublication?.paperIsOa !== null && openAlexPublication?.paperIsOa !== undefined && (
                <p className="mt-1">论文 OA（OpenAlex）：{openAlexPublication.paperIsOa ? openAlexPublication.paperOaStatus ?? "是" : "否"}；此项不代表期刊 OA。</p>
              )}
              <a
                href={letPub?.journalUrl ?? "https://www.letpub.com.cn/index.php?page=journalapp"}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block underline underline-offset-2"
              >
                {letPub?.journalUrl ? "打开匹配期刊 LetPub 页面 ↗" : "前往 LetPub 人工查询 ↗"}
              </a>
            </div>
          ) : publication?.type === "proceedings-article" ? (
            <p className="mt-3 text-xs text-zinc-500">会议论文不适用期刊影响因子（JIF）。</p>
          ) : (
            <p className="mt-3 text-xs text-zinc-500">
              出版类型尚未核验；不显示期刊 JIF，避免把会议或其他出版物误判为期刊。
            </p>
          )}
          {!sourceConflict &&
            publication?.venue &&
            row.venue &&
            !publicationVenuesMatch(publication.venue, row.venue) && (
              <p className="mt-2 text-xs text-amber-700">
                已有来源记录与 Crossref 来源不同；现有来源保持不变，需人工核验。
              </p>
            )}
        </section>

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
