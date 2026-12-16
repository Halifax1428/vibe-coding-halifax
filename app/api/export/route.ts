import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  derivePublicationEvidence,
  type CrossrefSnapshot,
  type LetPubSnapshot,
  type OpenAlexSnapshot,
  type WosEvidence,
} from "@/lib/publication-evidence";
import { wosSearchUrl } from "@/lib/wos";

interface PaperRow {
  id: number;
  arxiv_id: string;
  source: string;
  title: string;
  abstract: string;
  authors: string;
  published: string;
  venue: string | null;
  cited_by: number | null;
  relevance: number | null;
  status: string;
}

interface SnapshotRow {
  source: "crossref" | "openalex" | "letpub";
  query_hash: string;
  response: string;
  fetched_at: string;
}

interface WosRow {
  paper_id: number;
  match_method: "doi" | "title";
  collection: string | null;
  categories_json: string;
  accession_number: string | null;
  source_name: string | null;
  publication_year: number | null;
  cited_by: number | null;
  document_type: string | null;
  imported_at: string;
}

interface EvidenceSnapshots {
  crossref?: CrossrefSnapshot;
  openalex?: OpenAlexSnapshot;
  letpub?: LetPubSnapshot;
  crossrefFetchedAt?: string;
  openalexFetchedAt?: string;
  letpubFetchedAt?: string;
}

function parseJson<T>(value: string): T | undefined {
  try {
    return JSON.parse(value) as T;
  } catch {
    return undefined;
  }
}

function categoriesFromJson(value: string): string[] {
  const parsed = parseJson<unknown>(value);
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
}

function authorsFromJson(value: string): string[] {
  const parsed = parseJson<unknown>(value);
  return Array.isArray(parsed) ? parsed.filter((author): author is string => typeof author === "string") : [];
}

function sourceRecordUrl(row: PaperRow): string {
  if (row.source === "openalex" && row.arxiv_id.startsWith("openalex:")) {
    return `https://openalex.org/${encodeURIComponent(row.arxiv_id.slice("openalex:".length))}`;
  }
  return `https://arxiv.org/abs/${encodeURIComponent(row.arxiv_id)}`;
}

function sourceRecordLabel(row: PaperRow): string {
  return row.source === "openalex" ? row.arxiv_id.replace(/^openalex:/, "OpenAlex ") : `arXiv ${row.arxiv_id}`;
}

function crossrefUrl(doi: string | null | undefined, title: string): string {
  return doi
    ? `https://doi.org/${encodeURIComponent(doi)}`
    : `https://search.crossref.org/?q=${encodeURIComponent(title)}`;
}

function openAlexUrl(title: string): string {
  return `https://api.openalex.org/works?filter=${encodeURIComponent(`title.search:${title}`)}&per-page=5`;
}

function letPubUrl(issn: string | undefined, journalUrl: string | null | undefined): string {
  if (journalUrl) return journalUrl;
  if (issn) {
    return `https://www.letpub.com.cn/index.php?page=journalapp&view=search&searchissn=${encodeURIComponent(issn)}`;
  }
  return "https://www.letpub.com.cn/index.php?page=journalapp";
}

function valueOrDash(value: string | number | null | undefined): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

function yesNoUnknown(value: boolean | null | undefined): string {
  return value === null || value === undefined ? "未知" : value ? "是" : "否";
}

function journalOaLabel(value: LetPubSnapshot["journalOa"]): string {
  if (value === "yes") return "是";
  if (value === "hybrid") return "混合 OA";
  if (value === "no") return "否";
  return "未知";
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { ids?: unknown; format?: unknown };
    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0))]
      : [];

    if (ids.length === 0) {
      return NextResponse.json({ error: "至少选择一篇" }, { status: 400 });
    }

    const format = body.format === "md" ? "md" : "json";
    const db = getDb();
    const placeholders = ids.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT id, arxiv_id, source, title, abstract, authors, published, venue, cited_by, relevance, status
         FROM papers WHERE id IN (${placeholders}) ORDER BY published DESC, id DESC`,
      )
      .all(...ids) as unknown as PaperRow[];

    if (rows.length === 0) {
      return NextResponse.json({ error: "没有匹配的论文" }, { status: 404 });
    }

    const snapshotsByHash = new Map<string, EvidenceSnapshots>();
    const snapshots = db
      .prepare(
        `SELECT source, query_hash, response, fetched_at
         FROM fetch_snapshots
         WHERE source IN ('crossref', 'openalex', 'letpub')
         ORDER BY id`,
      )
      .all() as unknown as SnapshotRow[];
    for (const snapshot of snapshots) {
      const current = snapshotsByHash.get(snapshot.query_hash) ?? {};
      if (snapshot.source === "crossref") {
        current.crossref = parseJson<CrossrefSnapshot>(snapshot.response);
        current.crossrefFetchedAt = snapshot.fetched_at;
      } else if (snapshot.source === "openalex") {
        current.openalex = parseJson<OpenAlexSnapshot>(snapshot.response);
        current.openalexFetchedAt = snapshot.fetched_at;
      } else {
        current.letpub = parseJson<LetPubSnapshot>(snapshot.response);
        current.letpubFetchedAt = snapshot.fetched_at;
      }
      snapshotsByHash.set(snapshot.query_hash, current);
    }

    const wosByPaperId = new Map<number, WosRow>();
    const wosRows = db
      .prepare(
        `SELECT w.paper_id, w.match_method, w.collection, w.categories_json, w.accession_number,
                w.source_name, w.publication_year, w.cited_by, w.document_type, i.imported_at
         FROM wos_records w
         JOIN wos_imports i ON i.id = w.import_id
         WHERE w.paper_id IS NOT NULL AND w.match_method IN ('doi', 'title')
         ORDER BY w.id DESC`,
      )
      .all() as unknown as WosRow[];
    for (const row of wosRows) {
      if (!wosByPaperId.has(row.paper_id)) wosByPaperId.set(row.paper_id, row);
    }

    const papers = rows.map((row) => {
      const snapshots = snapshotsByHash.get(createHash("sha256").update(row.title).digest("hex"));
      const crossref = snapshots?.crossref;
      const openalex = snapshots?.openalex;
      const letpub = snapshots?.letpub;
      const wosRecord = wosByPaperId.get(row.id);
      const wos: WosEvidence | undefined = wosRecord
        ? {
            matched: true,
            matchMethod: wosRecord.match_method,
            collection: wosRecord.collection,
            categories: categoriesFromJson(wosRecord.categories_json),
            accessionNumber: wosRecord.accession_number,
          }
        : undefined;
      const evidence = derivePublicationEvidence({
        source: row.source,
        storedVenue: row.venue,
        crossref,
        openalex,
        letpub,
        wos,
      });
      const crossrefPublication = crossref?.titleMatched === true ? crossref : undefined;
      const openAlexPublication = openalex?.titleMatched === true ? openalex : undefined;
      const issn = crossrefPublication?.issn?.[0];

      return {
        id: row.id,
        title: row.title,
        abstract: row.abstract,
        authors: authorsFromJson(row.authors),
        published: row.published,
        status: row.status,
        relevance: row.relevance,
        citedBy: row.cited_by,
        source: {
          type: row.source,
          identifier: row.arxiv_id,
          label: sourceRecordLabel(row),
          url: sourceRecordUrl(row),
        },
        evidence: {
          status: evidence.status,
          label: evidence.label,
          reason: evidence.reason,
          priority: evidence.priority,
          publicationKind: evidence.publicationKind,
          venueConflict: evidence.venueConflict,
          storedVenue: row.venue,
        },
        publication: {
          doi: crossrefPublication?.doi ?? null,
          type: crossrefPublication?.type ?? null,
          venue: crossrefPublication?.venue ?? null,
          issn: crossrefPublication?.issn ?? [],
          publisher: crossrefPublication?.publisher ?? null,
          year: crossrefPublication?.year ?? null,
          crossref: {
            status: evidence.crossrefStatus,
            exactTitleMatch: crossref?.titleMatched === true,
            checkedAt: snapshots?.crossrefFetchedAt ?? null,
          },
          openalex: {
            status: evidence.openalexStatus,
            exactTitleMatch: openalex?.titleMatched === true,
            venue: openAlexPublication?.venue ?? null,
            citedBy: openAlexPublication?.citedBy ?? null,
            checkedAt: snapshots?.openalexFetchedAt ?? null,
          },
        },
        journalMetrics: {
          status: letpub?.status ?? "pending",
          journalName: letpub?.matched === true ? letpub.journalName ?? null : null,
          impactFactor: letpub?.matched === true ? letpub.impactFactor ?? null : null,
          impactFactorLabel: letpub?.matched === true ? letpub.impactFactorLabel ?? null : null,
          jcrQuartile: letpub?.matched === true ? letpub.jcrQuartile ?? null : null,
          scie: letpub?.matched === true ? letpub.scie ?? null : null,
          journalOa: letpub?.matched === true ? letpub.journalOa ?? null : null,
          dataYear: letpub?.matched === true ? letpub.dataYear ?? null : null,
          paperOaStatus: openAlexPublication?.paperOaStatus ?? null,
          paperIsOa: openAlexPublication?.paperIsOa ?? null,
          journalIsOa: openAlexPublication?.journalIsOa ?? null,
          checkedAt: snapshots?.letpubFetchedAt ?? null,
        },
        wos: wosRecord
          ? {
              matchMethod: wosRecord.match_method,
              collection: wosRecord.collection,
              categories: categoriesFromJson(wosRecord.categories_json),
              accessionNumber: wosRecord.accession_number,
              sourceName: wosRecord.source_name,
              publicationYear: wosRecord.publication_year,
              citedByAtExport: wosRecord.cited_by,
              documentType: wosRecord.document_type,
              importedAt: wosRecord.imported_at,
            }
          : null,
        verificationLinks: {
          crossref: crossrefUrl(crossrefPublication?.doi, row.title),
          openalex: openAlexUrl(row.title),
          letpub: letPubUrl(issn, letpub?.journalUrl),
          wos: wosSearchUrl(row.title),
        },
      };
    });

    const exportedAt = new Date().toISOString();
    const date = exportedAt.slice(0, 10);
    const payload = {
      schemaVersion: "2.0",
      exportedAt,
      scope: "selected-knowledge-base-papers",
      count: papers.length,
      notes: [
        "出版来源只采纳 Crossref/OpenAlex 的精确标题核验；来源冲突不会自动选边。",
        "JCR、SCIE、JIF 与期刊 OA 为 LetPub 的第三方展示数据，需按导出中的链接人工核对版次。",
        "会议不适用期刊 JCR、SCIE 或 JIF；论文 OA 与期刊 OA 分开记录。",
        "WoS 只包含用户主动导入并严格关联的最小证据，不含原始 RIS、账号、Cookie 或登录信息。",
      ],
      papers,
    };

    if (format === "md") {
      const md = [
        "# 海洲 可审计阅读清单",
        "",
        `导出时间：${exportedAt} · 共 ${papers.length} 篇`,
        "",
        "> 出版来源仅来自 Crossref/OpenAlex 的精确标题核验；JCR、SCIE、JIF 与期刊 OA 为 LetPub 展示数据，阅读前请打开文末链接人工核对版次。会议不适用期刊 JCR、SCIE 或 JIF。",
        "",
        ...papers.map((paper, index) => {
          const metrics = paper.journalMetrics;
          const wos = paper.wos;
          return [
            `## ${index + 1}. ${paper.title}`,
            "",
            `- 记录：${paper.source.label} · ${paper.source.url}`,
            `- 发表：${valueOrDash(paper.published.slice(0, 10))} · 本地状态：${valueOrDash(paper.status)} · 相关性：${valueOrDash(paper.relevance)}`,
            `- 阅读证据：${paper.evidence.label}（${paper.evidence.reason}）`,
            `- 出版：${valueOrDash(paper.publication.venue)} · ${valueOrDash(paper.publication.type)} · DOI：${valueOrDash(paper.publication.doi)}`,
            `- Crossref：${paper.publication.crossref.status} · 精确标题：${yesNoUnknown(paper.publication.crossref.exactTitleMatch)} · 查询时间：${valueOrDash(paper.publication.crossref.checkedAt)}`,
            `- OpenAlex：${paper.publication.openalex.status} · 精确标题：${yesNoUnknown(paper.publication.openalex.exactTitleMatch)} · 查询时间：${valueOrDash(paper.publication.openalex.checkedAt)}`,
            `- 期刊指标：JIF ${valueOrDash(metrics.impactFactorLabel ?? metrics.impactFactor)} · JCR ${valueOrDash(metrics.jcrQuartile)} · SCIE ${yesNoUnknown(metrics.scie)} · 期刊 OA ${journalOaLabel(metrics.journalOa)} · 论文 OA ${yesNoUnknown(metrics.paperIsOa)}${metrics.dataYear ? ` · LetPub ${metrics.dataYear}版` : ""}`,
            `- WoS：${wos ? `${wos.matchMethod === "doi" ? "DOI 精确关联" : "规范化标题完全一致"} · ${valueOrDash(wos.collection)} · 分类 ${wos.categories.join("；") || "—"} · 导入 ${wos.importedAt}` : "未导入关联记录"}`,
            `- 核对：Crossref ${paper.verificationLinks.crossref} · OpenAlex ${paper.verificationLinks.openalex} · LetPub ${paper.verificationLinks.letpub} · WoS ${paper.verificationLinks.wos}`,
            "",
            paper.abstract,
            "",
          ].join("\n");
        }),
      ].join("\n");

      return new NextResponse(md, {
        headers: {
          "content-type": "text/markdown; charset=utf-8",
          "content-disposition": `attachment; filename="haizhou-auditable-reading-list-${date}.md"`,
        },
      });
    }

    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="haizhou-auditable-reading-list-${date}.json"`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
