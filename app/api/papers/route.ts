import { createHash } from "node:crypto";
import { NextResponse, connection } from "next/server";
import { getDb, isReplayMode } from "@/lib/db";
import {
  derivePublicationEvidence,
  type CrossrefSnapshot,
  type LetPubSnapshot,
  type OpenAlexSnapshot,
  type WosEvidence,
} from "@/lib/publication-evidence";

// 注意：next.config.ts 已开启 cacheComponents，此文件不能写 export const dynamic。
// 两者互斥，会报 "Route segment config dynamic is not compatible with nextConfig.cacheComponents"。
//
// 但也不能什么都不写：node:sqlite 是同步驱动，构建期查询会静默完成，
// Next 会把 GET 当成可预渲染 → 生产环境返回构建那一刻的数据（永远是旧的）。
// 官方解法是在查询前 await connection()，声明"这一行之后必须等请求到达才执行"。

export interface PaperRow {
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
  relevance: number | null;
  created_at: string;
  comment: string | null;
  code_url: string | null;
  has_code: number | null;
}

export async function GET() {
  try {
    // 必须：否则构建期会把查询结果固化成静态响应
    await connection();

    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM papers ORDER BY published DESC")
      .all() as unknown as PaperRow[];
    const snapshotsByHash = new Map<
      string,
      { crossref?: CrossrefSnapshot; openalex?: OpenAlexSnapshot; letpub?: LetPubSnapshot }
    >();
    const snapshots = db.prepare(
      "SELECT source, query_hash, response FROM fetch_snapshots WHERE source IN ('crossref', 'openalex', 'letpub') ORDER BY id",
    ).all() as unknown as {
        source: "crossref" | "openalex" | "letpub";
        query_hash: string;
        response: string;
      }[];
    for (const row of snapshots) {
      const current = snapshotsByHash.get(row.query_hash) ?? {};
      try {
        const response = JSON.parse(row.response) as unknown;
        if (row.source === "crossref") current.crossref = response as CrossrefSnapshot;
        else if (row.source === "openalex") current.openalex = response as OpenAlexSnapshot;
        else current.letpub = response as LetPubSnapshot;
        snapshotsByHash.set(row.query_hash, current);
      } catch {
        snapshotsByHash.set(row.query_hash, current);
      }
    }
    const wosByPaperId = new Map<
      number,
      WosEvidence & {
        sourceName?: string | null;
        publicationYear?: number | null;
        citedBy?: number | null;
        documentType?: string | null;
        importedAt?: string;
      }
    >();
    const wosRows = db.prepare(
      `SELECT w.paper_id, w.match_method, w.collection, w.categories_json, w.accession_number,
              w.source_name, w.publication_year, w.cited_by, w.document_type, i.imported_at
       FROM wos_records w
       JOIN wos_imports i ON i.id = w.import_id
       WHERE w.paper_id IS NOT NULL AND w.match_method IN ('doi', 'title')
       ORDER BY w.id DESC`,
    ).all() as unknown as {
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
    }[];
    for (const row of wosRows) {
      if (wosByPaperId.has(row.paper_id)) continue;
      let categories: string[] = [];
      try {
        const parsed = JSON.parse(row.categories_json) as unknown;
        if (Array.isArray(parsed)) categories = parsed.filter((item): item is string => typeof item === "string");
      } catch {
        categories = [];
      }
      wosByPaperId.set(row.paper_id, {
        matched: true,
        matchMethod: row.match_method,
        collection: row.collection,
        categories,
        accessionNumber: row.accession_number,
        sourceName: row.source_name,
        publicationYear: row.publication_year,
        citedBy: row.cited_by,
        documentType: row.document_type,
        importedAt: row.imported_at,
      });
    }
    const wosImportCount = db
      .prepare("SELECT COUNT(*) AS n FROM wos_imports")
      .get() as { n: number };

    const papers = rows.map((r) => {
      const queryHash = createHash("sha256").update(r.title).digest("hex");
      const snapshot = snapshotsByHash.get(queryHash);
      const crossref = snapshot?.crossref;
      const openalex = snapshot?.openalex;
      const letpub = snapshot?.letpub;
      const wos = wosByPaperId.get(r.id);
      const crossrefVenue =
        crossref?.titleMatched && typeof crossref.venue === "string" ? crossref.venue : null;
      const openalexVenue =
        openalex?.titleMatched && typeof openalex.venue === "string" ? openalex.venue : null;
      const evidence = derivePublicationEvidence({
        source: r.source,
        storedVenue: r.venue,
        crossref,
        openalex,
        letpub,
        wos,
      });

      return {
        id: r.id,
        arxivId: r.arxiv_id,
        title: r.title,
        abstract: r.abstract,
        published: r.published,
        authors: JSON.parse(r.authors || "[]") as string[],
        status: r.status,
        source: r.source,
        venue: r.venue,
        venueEnrichmentStatus: evidence.status,
        evidence,
        publication: {
          doi: crossref?.titleMatched ? crossref.doi ?? null : null,
          type: crossref?.titleMatched ? crossref.type ?? null : null,
          venue: crossrefVenue,
          issn: crossref?.titleMatched ? crossref.issn ?? [] : [],
          publisher: crossref?.titleMatched ? crossref.publisher ?? null : null,
          year: crossref?.titleMatched ? crossref.year ?? null : null,
          crossrefStatus: evidence.crossrefStatus,
          openalexStatus: evidence.openalexStatus,
          venueConflict: evidence.venueConflict,
        },
        journalMetrics: {
          status: letpub?.status ?? "pending",
          journalName: letpub?.matched ? letpub.journalName ?? null : null,
          impactFactor: letpub?.matched ? letpub.impactFactor ?? null : null,
          impactFactorLabel: letpub?.matched ? letpub.impactFactorLabel ?? null : null,
          jcrQuartile: letpub?.matched ? letpub.jcrQuartile ?? null : null,
          scie: letpub?.matched ? letpub.scie ?? null : null,
          journalOa: letpub?.matched ? letpub.journalOa ?? null : null,
          dataYear: letpub?.matched ? letpub.dataYear ?? null : null,
          journalUrl: letpub?.matched ? letpub.journalUrl ?? null : null,
          paperOaStatus: openalex?.titleMatched ? openalex.paperOaStatus ?? null : null,
          paperIsOa: openalex?.titleMatched ? openalex.paperIsOa ?? null : null,
          journalIsOa: openalex?.titleMatched ? openalex.journalIsOa ?? null : null,
        },
        wos: wos ?? null,
        citedBy: r.cited_by,
        relevance: r.relevance,
        createdAt: r.created_at,
        comment: r.comment ?? "",
        codeUrl: r.code_url,
        hasCode: (r.has_code ?? 0) === 1,
      };
    });

    const byStatus = db
      .prepare("SELECT status, COUNT(*) AS n FROM papers GROUP BY status")
      .all() as unknown as { status: string; n: number }[];
    const evidenceStats = papers.reduce<Record<string, number>>((stats, paper) => {
      stats[paper.evidence.status] = (stats[paper.evidence.status] ?? 0) + 1;
      return stats;
    }, {});
    const pendingVerification = papers.filter((paper) => paper.evidence.status === "pending").length;
    const verificationQueueCount = rows.filter((row) => {
      const queryHash = createHash("sha256").update(row.title).digest("hex");
      const snapshot = snapshotsByHash.get(queryHash);
      const crossref = snapshot?.crossref;
      return (
        !crossref ||
        !snapshot?.openalex ||
        (crossref.titleMatched === true &&
          crossref.type === "journal-article" &&
          !snapshot?.letpub)
      );
    }).length;

    return NextResponse.json({
      mode: isReplayMode() ? "replay" : "live",
      count: papers.length,
      stats: Object.fromEntries(byStatus.map((s) => [s.status, s.n])),
      evidenceStats,
      pendingVerification,
      verificationQueueCount,
      wosImportCount: wosImportCount.n,
      papers,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
