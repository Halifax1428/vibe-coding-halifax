import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { fetchArxiv, parseAtom, type ArxivPaper } from "@/lib/arxiv";
import { getDb, getSettings } from "@/lib/db";
import {
  normalizePaperTitle,
  parseOpenAlexSearch,
  searchOpenAlex,
  type OpenAlexSearchPaper,
} from "@/lib/openalex";

type SearchSource = "openalex" | "arxiv";

interface SearchPaper {
  identifier: string;
  title: string;
  abstract: string;
  published: string;
  authors: string[];
  source: SearchSource;
  venue: string | null;
  citedBy: number | null;
  comment: string;
  codeUrl: string | null;
  hasCode: boolean;
}

function fromArxiv(paper: ArxivPaper): SearchPaper {
  return {
    identifier: paper.arxivId,
    title: paper.title,
    abstract: paper.abstract,
    published: paper.published,
    authors: paper.authors,
    source: "arxiv",
    venue: null,
    citedBy: null,
    comment: paper.comment,
    codeUrl: paper.codeUrl,
    hasCode: paper.hasCode,
  };
}

function fromOpenAlex(paper: OpenAlexSearchPaper): SearchPaper {
  return {
    identifier: paper.identifier,
    title: paper.title,
    abstract: paper.abstract,
    published: paper.published,
    authors: paper.authors,
    source: "openalex",
    venue: paper.venue,
    citedBy: paper.citedBy,
    comment: "",
    codeUrl: null,
    hasCode: false,
  };
}

/**
 * 通过稳定外部 ID 去重；若 OpenAlex 和 arXiv 是同一篇但没有共享 ID，
 * 仅对规范化标题完全一致的记录合并，避免把相似标题误合并。
 */
function insertMany(papers: SearchPaper[]): {
  added: number;
  addedIds: number[];
  total: number;
  duplicateTitles: number;
} {
  const db = getDb();
  const existing = db.prepare("SELECT arxiv_id, title FROM papers").all() as unknown as {
    arxiv_id: string;
    title: string;
  }[];
  const knownIds = new Set(existing.map((row) => row.arxiv_id));
  const knownTitles = new Set(existing.map((row) => normalizePaperTitle(row.title)));
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO papers
       (arxiv_id, title, abstract, published, authors, status, source, venue, cited_by, comment, code_url, has_code)
     VALUES (?, ?, ?, ?, ?, 'inbox', ?, ?, ?, ?, ?, ?)`,
  );

  let added = 0;
  let duplicateTitles = 0;
  const addedIds: number[] = [];
  for (const paper of papers) {
    const normalizedTitle = normalizePaperTitle(paper.title);
    if (!paper.identifier || !normalizedTitle || knownIds.has(paper.identifier)) continue;
    if (knownTitles.has(normalizedTitle)) {
      duplicateTitles += 1;
      continue;
    }
    const result = stmt.run(
      paper.identifier,
      paper.title,
      paper.abstract,
      paper.published,
      JSON.stringify(paper.authors),
      paper.source,
      paper.venue,
      paper.citedBy,
      paper.comment || null,
      paper.codeUrl,
      paper.hasCode ? 1 : 0,
    );
    if (result.changes === 1) {
      added += 1;
      addedIds.push(Number(result.lastInsertRowid));
      knownIds.add(paper.identifier);
      knownTitles.add(normalizedTitle);
    }
  }

  const total = (db.prepare("SELECT COUNT(*) AS n FROM papers").get() as { n: number }).n;
  return { added, addedIds, total, duplicateTitles };
}

async function getPapers(
  source: SearchSource,
  query: string,
  mode: "live" | "replay",
): Promise<{ papers: SearchPaper[]; raw: string; resultSource: "live" | "snapshot" }> {
  const db = getDb();
  const snapshotSource = source === "openalex" ? "openalex-search" : "arxiv";
  const queryHash = createHash("sha256").update(`${snapshotSource}\n${query}`).digest("hex");

  if (mode === "replay") {
    const snapshot = db
      .prepare(
        "SELECT response FROM fetch_snapshots WHERE source = ? AND query_hash = ? ORDER BY id DESC LIMIT 1",
      )
      .get(snapshotSource, queryHash) as { response: string } | undefined;
    if (!snapshot) {
      throw new Error(`离线模式没有该 ${source === "openalex" ? "OpenAlex 正式论文" : "arXiv 预印本"}查询的可用快照。请先在实时模式抓取一次。`);
    }
    return {
      papers:
        source === "openalex"
          ? parseOpenAlexSearch(snapshot.response).map(fromOpenAlex)
          : parseAtom(snapshot.response).map(fromArxiv),
      raw: snapshot.response,
      resultSource: "snapshot",
    };
  }

  const result =
    source === "openalex"
      ? await searchOpenAlex(query).then(({ raw, papers }) => ({ raw, papers: papers.map(fromOpenAlex) }))
      : await fetchArxiv(query).then(({ raw, papers }) => ({ raw, papers: papers.map(fromArxiv) }));
  db.prepare("INSERT INTO fetch_snapshots (source, query_hash, response) VALUES (?, ?, ?)").run(
    snapshotSource,
    queryHash,
    result.raw,
  );
  return { ...result, resultSource: "live" };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { mode?: unknown; source?: unknown };
    const mode = body.mode === "live" ? "live" : "replay";
    const source: SearchSource = body.source === "arxiv" ? "arxiv" : "openalex";
    const settings = getSettings();
    const query = source === "openalex" ? settings.openAlexQuery : settings.arxivQuery;
    const result = await getPapers(source, query, mode);
    const inserted = insertMany(result.papers);

    return NextResponse.json({
      mode,
      source,
      sourceLabel: source === "openalex" ? "OpenAlex 正式论文" : "arXiv 预印本",
      resultSource: result.resultSource,
      topic: settings.topic,
      query,
      parsed: result.papers.length,
      ...inserted,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
