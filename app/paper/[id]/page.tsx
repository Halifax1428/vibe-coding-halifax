import { createHash } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScorePanel } from "@/components/ScorePanel";
import { getDb } from "@/lib/db";
import { publicationVenuesMatch } from "@/lib/publication";
import { derivePublicationEvidence } from "@/lib/publication-evidence";
import { wosSearchUrl } from "@/lib/wos";

interface Row {
  id: number;
  arxiv_id: string;
  title: string;
  abstract: string;
  published: string;
  authors: string;
  status: string;
  source: string;
  venue: string | null;
  cited_by: number | null;
  comment: string | null;
  code_url: string | null;
  has_code: number | null;
}

interface CrossrefMetadata {
  titleMatched?: boolean;
  matchedTitle?: string | null;
  reason?: string;
  doi?: string | null;
  venue?: string | null;
  type?: string | null;
  issn?: string[];
  publisher?: string | null;
  year?: number | null;
}

interface OpenAlexMetadata {
  titleMatched?: boolean;
  matchedTitle?: string | null;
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
  jcrQuartile?: "Q1" | "Q2" | "Q3" | "Q4" | null;
  scie?: boolean | null;
  journalOa?: "yes" | "hybrid" | "no" | null;
  dataYear?: string | null;
  journalUrl?: string | null;
  status?: string;
}

interface WosMetadata {
  match_method: "doi" | "title";
  accession_number: string | null;
  collection: string | null;
  categories_json: string;
  source_name: string | null;
  publication_year: number | null;
  cited_by: number | null;
  document_type: string | null;
  imported_at: string;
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
      "SELECT response, fetched_at FROM fetch_snapshots WHERE source = 'crossref' AND query_hash = ? ORDER BY id DESC LIMIT 1",
    )
    .get(titleHash) as { response: string; fetched_at: string } | undefined;
  const openAlexSnapshot = db
    .prepare(
      "SELECT response, fetched_at FROM fetch_snapshots WHERE source = 'openalex' AND query_hash = ? ORDER BY id DESC LIMIT 1",
    )
    .get(titleHash) as { response: string; fetched_at: string } | undefined;
  const letPubSnapshot = db
    .prepare(
      "SELECT response, fetched_at FROM fetch_snapshots WHERE source = 'letpub' AND query_hash = ? ORDER BY id DESC LIMIT 1",
    )
    .get(titleHash) as { response: string; fetched_at: string } | undefined;
  const wosRecord = db
    .prepare(
      `SELECT w.match_method, w.accession_number, w.collection, w.categories_json, w.source_name,
              w.publication_year, w.cited_by, w.document_type, i.imported_at
       FROM wos_records w
       JOIN wos_imports i ON i.id = w.import_id
       WHERE w.paper_id = ? AND w.match_method IN ('doi', 'title')
       ORDER BY w.id DESC LIMIT 1`,
    )
    .get(row.id) as WosMetadata | undefined;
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
  const crossrefEvidence = publication;
  const openAlexEvidence = openAlexPublication;
  if (!publication?.titleMatched) publication = null;
  if (!openAlexPublication?.titleMatched) openAlexPublication = null;
  const isJournal = publication?.type === "journal-article";
  const letPubVenue = publication?.venue ?? row.venue;
  const sourceConflict =
    !!publication?.venue &&
    !!openAlexPublication?.venue &&
    !publicationVenuesMatch(publication.venue, openAlexPublication.venue);
  const crossrefQueryUrl = publication?.doi
    ? `https://doi.org/${encodeURIComponent(publication.doi)}`
    : `https://search.crossref.org/?q=${encodeURIComponent(row.title)}`;
  const openAlexQueryUrl = `https://api.openalex.org/works?filter=${encodeURIComponent(`title.search:${row.title}`)}&per-page=5`;
  const letPubQueryUrl = publication?.issn?.[0]
    ? `https://www.letpub.com.cn/index.php?page=journalapp&view=search&searchissn=${encodeURIComponent(publication.issn[0])}`
    : "https://www.letpub.com.cn/index.php?page=journalapp";
  const isConference = publication?.type === "proceedings-article";
  const isOpenAlexRecord = row.source === "openalex" && row.arxiv_id.startsWith("openalex:");
  const openAlexWorkId = isOpenAlexRecord ? row.arxiv_id.slice("openalex:".length) : null;
  const recordLabel = isOpenAlexRecord ? `OpenAlex ${openAlexWorkId}` : `arXiv ${row.arxiv_id}`;
  const recordUrl = isOpenAlexRecord
    ? `https://openalex.org/${encodeURIComponent(openAlexWorkId ?? "")}`
    : `https://arxiv.org/abs/${encodeURIComponent(row.arxiv_id)}`;
  const evidence = derivePublicationEvidence({
    source: row.source,
    storedVenue: row.venue,
    crossref: crossrefEvidence ?? undefined,
    openalex: openAlexEvidence ?? undefined,
    letpub: letPub ?? undefined,
    wos: wosRecord
      ? {
          matched: true,
          matchMethod: wosRecord.match_method,
          collection: wosRecord.collection,
          categories: (() => {
            try {
              const parsed = JSON.parse(wosRecord.categories_json) as unknown;
              return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
            } catch {
              return [];
            }
          })(),
          accessionNumber: wosRecord.accession_number,
        }
      : undefined,
  });
  const wosCategories = (() => {
    if (!wosRecord) return [];
    try {
      const parsed = JSON.parse(wosRecord.categories_json) as unknown;
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  })();
  const wosQueryUrl = wosSearchUrl(row.title);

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
          <span className="font-mono text-zinc-500">{recordLabel}</span>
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
            <span className="text-zinc-500">{row.source === "arxiv" ? "arXiv comment：" : "来源备注："}</span>
            {row.comment}
          </p>
        )}

        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-medium text-zinc-900">出版来源与指标</h2>
          <div
            className={`mt-3 rounded-lg px-3 py-2 text-xs ${
              evidence.priority === "high"
                ? "bg-emerald-50 text-emerald-800"
                : evidence.priority === "review"
                  ? "bg-sky-50 text-sky-800"
                  : "bg-amber-50 text-amber-800"
            }`}
          >
            <p className="font-medium">证据状态：{evidence.label}</p>
            <p className="mt-1">{evidence.reason}</p>
          </div>
          {publication ? (
            <div className="mt-3 space-y-2 text-sm text-zinc-600">
              <p>
                Crossref 精确标题匹配（唯一期刊/会议候选）
                {publication.type ? ` · ${publication.type}` : ""}
                {publication.year ? ` · ${publication.year}` : ""}
              </p>
              {publication.venue && (
                <p>
                  {isConference ? "会议 / 论文集：" : "期刊："}
                  {publication.venue}
                  {isConference && publication.year ? ` ${publication.year}` : ""}
                </p>
              )}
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
              <a
                href={letPub?.journalUrl ?? letPubQueryUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block underline underline-offset-2"
              >
                {letPub?.journalUrl ? "打开匹配期刊 LetPub 页面 ↗" : "前往 LetPub 人工查询 ↗"}
              </a>
            </div>
          ) : isConference ? (
            <p className="mt-3 text-xs text-zinc-500">
              已按会议论文处理：展示会议 / 论文集名称与出版年，不套用期刊 JIF 或 JCR 分区。
            </p>
          ) : (
            <p className="mt-3 text-xs text-zinc-500">
              出版类型尚未核验；不显示期刊 JIF，避免把会议或其他出版物误判为期刊。
            </p>
          )}
          <p className="mt-3 text-xs text-zinc-600">
            论文 OA（OpenAlex）：
            {openAlexPublication?.paperIsOa === true
              ? openAlexPublication.paperOaStatus ?? "开放获取"
              : openAlexPublication?.paperIsOa === false
                ? "非 OA"
                : "待核验"}
            {"；"}该状态针对论文版本，不代表期刊是否为 OA。
          </p>
          <div className="mt-3 rounded-lg bg-cyan-50 p-3 text-xs text-cyan-900 ring-1 ring-cyan-100">
            <p className="font-medium">Web of Science 核验</p>
            {wosRecord ? (
              <div className="mt-2 space-y-1">
                <p>
                  已关联 · {wosRecord.match_method === "doi" ? "DOI 精确匹配" : "规范化标题完全一致"}
                  {wosRecord.collection ? ` · ${wosRecord.collection}` : ""}
                </p>
                {wosCategories.length > 0 && <p>WoS 分类字段：{wosCategories.join(" · ")}</p>}
                {wosRecord.accession_number && <p>Accession Number：{wosRecord.accession_number}</p>}
                {wosRecord.source_name && <p>WoS 来源：{wosRecord.source_name}</p>}
                {wosRecord.publication_year && <p>WoS 出版年：{wosRecord.publication_year}</p>}
                {typeof wosRecord.cited_by === "number" && <p>WoS 导出时被引：{wosRecord.cited_by}</p>}
                <p className="text-cyan-700">导入时间：{wosRecord.imported_at}。仅保存最小核验字段，未保存原始 RIS 文件。</p>
              </div>
            ) : (
              <p className="mt-1">尚未关联本地 WoS 导出记录；这不代表未被 WoS 收录。</p>
            )}
            <a
              href={wosQueryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block underline underline-offset-2"
            >
              在 Web of Science 人工检索 ↗
            </a>
          </div>
          <div className="mt-4 border-t border-zinc-100 pt-3">
            <h3 className="text-xs font-medium text-zinc-800">逐篇来源追溯</h3>
            <ul className="mt-2 space-y-2 text-xs text-zinc-600">
              <li>
                Crossref：
                {crossrefEvidence?.titleMatched
                  ? "精确标题匹配"
                  : crossrefEvidence?.reason === "ambiguous"
                    ? "存在多个精确标题候选"
                    : crossrefEvidence
                      ? "未精确匹配 / 不支持的出版类型"
                      : crossrefSnapshot
                        ? "快照无法解析"
                        : "尚未查询"}
                {crossrefEvidence?.matchedTitle && (
                  <span>
                    {" · "}{crossrefEvidence.titleMatched ? "匹配标题" : "候选标题"}：{crossrefEvidence.matchedTitle}
                  </span>
                )}
                {crossrefSnapshot && <span> · 查询时间：{crossrefSnapshot.fetched_at}</span>}
                {" · "}
                <a href={crossrefQueryUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline underline-offset-2">
                  {publication?.doi ? "打开 DOI 记录" : "按标题核对 Crossref"}
                </a>
              </li>
              <li>
                OpenAlex：
                {openAlexEvidence?.titleMatched
                  ? "精确标题匹配"
                  : openAlexEvidence
                    ? "未精确匹配"
                    : openAlexSnapshot
                      ? "快照无法解析"
                      : "尚未查询"}
                {openAlexEvidence?.matchedTitle && (
                  <span>
                    {" · "}{openAlexEvidence.titleMatched ? "匹配标题" : "候选标题"}：{openAlexEvidence.matchedTitle}
                  </span>
                )}
                {openAlexSnapshot && <span> · 查询时间：{openAlexSnapshot.fetched_at}</span>}
                {" · "}
                <a href={openAlexQueryUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline underline-offset-2">
                  打开标题检索结果
                </a>
              </li>
              {isJournal && (
                <li>
                  LetPub：{letPub?.matched ? "ISSN 精确匹配（第三方展示数据）" : letPubSnapshot ? "该 ISSN 未匹配" : "尚未查询"}
                  {letPubSnapshot && <span> · 查询时间：{letPubSnapshot.fetched_at}</span>}
                  {" · "}
                  <a href={letPub?.journalUrl ?? letPubQueryUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline underline-offset-2">
                    {letPub?.matched ? "核对期刊页面" : "按 ISSN / 期刊人工核对"}
                  </a>
                </li>
              )}
              <li>
                WoS：{wosRecord ? `已导入并${wosRecord.match_method === "doi" ? "按 DOI 精确关联" : "按规范化标题完全一致关联"}` : "未导入关联记录"}
                {wosRecord && <span> · 导入时间：{wosRecord.imported_at}</span>}
                {" · "}
                <a href={wosQueryUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 underline underline-offset-2">
                  打开 WoS 检索
                </a>
              </li>
            </ul>
            <p className="mt-2 text-[11px] text-zinc-400">
              匹配依据为规范化后标题完全一致；查询链接用于人工复核，不代表来源机构对分区或 OA 的背书。
            </p>
          </div>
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
              href={recordUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-sky-700 transition-colors hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              {isOpenAlexRecord ? "在 OpenAlex 查看来源记录 ↗" : "在 arXiv 查看原文 ↗"}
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
