/**
 * OpenAlex 权威补全：拿 venue 与引用数。
 * 必须用 filter=title.search: —— 用 search= 会混入无关高引论文（实测踩过）。
 */

const BASE = "https://api.openalex.org/works";
const OPENALEX_API_KEY = (process.env.OPENALEX_API_KEY ?? "").trim();
const OPENALEX_MAILTO = (process.env.OPENALEX_MAILTO ?? "noreply@example.com").trim();

export interface OpenAlexSearchPaper {
  identifier: string;
  title: string;
  abstract: string;
  published: string;
  authors: string[];
  venue: string | null;
  citedBy: number | null;
  paperOaStatus: "gold" | "green" | "hybrid" | "bronze" | "closed" | null;
  paperIsOa: boolean | null;
}

export interface OpenAlexInfo {
  venue: string | null;
  citedBy: number | null;
  matchedTitle: string | null;
  titleMatched: boolean;
  paperOaStatus: "gold" | "green" | "hybrid" | "bronze" | "closed" | null;
  paperIsOa: boolean | null;
  journalIsOa: boolean | null;
}

interface OpenAlexWork {
  id?: string;
  title?: string;
  abstract_inverted_index?: Record<string, number[]> | null;
  publication_date?: string;
  authorships?: { author?: { display_name?: string | null } | null }[];
  cited_by_count?: number;
  open_access?: { is_oa?: boolean; oa_status?: OpenAlexInfo["paperOaStatus"] };
  primary_location?: { source?: { display_name?: string; is_oa?: boolean } | null } | null;
}

export function normalizePaperTitle(title: string): string {
  return title.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function titlesMatch(expected: string, candidate: string | null | undefined): boolean {
  if (!candidate?.trim()) return false;
  return normalizePaperTitle(expected) === normalizePaperTitle(candidate);
}

function abstractFromInvertedIndex(index: Record<string, number[]> | null | undefined): string {
  if (!index) return "";
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of positions) words[position] = word;
  }
  return words.filter(Boolean).join(" ");
}

function openAlexIdentifier(id: string): string {
  const value = id.trim().split("/").pop();
  if (!value?.startsWith("W")) throw new Error("OpenAlex 响应缺少有效 Work ID");
  return `openalex:${value}`;
}

/**
 * 主检索入口：使用 OpenAlex 的语义搜索，而不是把 arXiv 预印本当作正式出版目录。
 * 返回的每条记录保留 OpenAlex Work ID，可直接追溯到原始条目。
 */
export async function searchOpenAlex(query: string, perPage = 30): Promise<{
  raw: string;
  papers: OpenAlexSearchPaper[];
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const url = new URL(BASE);
    url.searchParams.set("search", query.trim().slice(0, 180));
    url.searchParams.set("per-page", String(Math.min(Math.max(perPage, 1), 50)));
    if (OPENALEX_API_KEY) url.searchParams.set("api_key", OPENALEX_API_KEY);
    url.searchParams.set(
      "select",
      "id,title,abstract_inverted_index,publication_date,authorships,cited_by_count,primary_location,open_access",
    );
    const res = await fetch(url, {
      headers: { "user-agent": `Haizhou/0.1 (mailto:${OPENALEX_MAILTO})` },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);

    const raw = await res.text();
    const papers = parseOpenAlexSearch(raw);
    if (papers.length === 0) throw new Error("OpenAlex 未返回可入库的论文");
    return { raw, papers };
  } finally {
    clearTimeout(timer);
  }
}

/** 把 OpenAlex `/works?search=` 原始响应还原成可缓存、可离线回放的检索结果。 */
export function parseOpenAlexSearch(raw: string): OpenAlexSearchPaper[] {
  const json = JSON.parse(raw) as { results?: OpenAlexWork[] };
  return (json.results ?? []).flatMap((work) => {
    if (!work.id || !work.title?.trim()) return [];
    try {
      return [{
        identifier: openAlexIdentifier(work.id),
        title: work.title.trim(),
        abstract: abstractFromInvertedIndex(work.abstract_inverted_index),
        published: work.publication_date ?? "",
        authors: (work.authorships ?? [])
          .map((authorship) => authorship.author?.display_name?.trim() ?? "")
          .filter(Boolean)
          .slice(0, 8),
        venue: work.primary_location?.source?.display_name ?? null,
        citedBy: typeof work.cited_by_count === "number" ? work.cited_by_count : null,
        paperOaStatus: work.open_access?.oa_status ?? null,
        paperIsOa: typeof work.open_access?.is_oa === "boolean" ? work.open_access.is_oa : null,
      }];
    } catch {
      return [];
    }
  });
}

export async function lookupByTitle(title: string): Promise<OpenAlexInfo> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const url = new URL(
      `${BASE}?filter=${encodeURIComponent(`title.search:${title.slice(0, 180)}`)}&per_page=1&select=title,cited_by_count,primary_location,open_access`,
    );
    if (OPENALEX_API_KEY) url.searchParams.set("api_key", OPENALEX_API_KEY);
    const res = await fetch(url, {
      headers: { "user-agent": `Haizhou/0.1 (mailto:${OPENALEX_MAILTO})` },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = (await res.json()) as { results?: OpenAlexWork[] };
    const hit = json.results?.[0];
    if (!hit) {
      return {
        venue: null,
        citedBy: null,
        matchedTitle: null,
        titleMatched: false,
        paperOaStatus: null,
        paperIsOa: null,
        journalIsOa: null,
      };
    }

    const matchedTitle = hit.title ?? null;
    const titleMatched = titlesMatch(title, matchedTitle);
    if (!titleMatched) {
      return {
        venue: null,
        citedBy: null,
        matchedTitle,
        titleMatched: false,
        paperOaStatus: null,
        paperIsOa: null,
        journalIsOa: null,
      };
    }

    return {
      venue: hit.primary_location?.source?.display_name ?? null,
      citedBy: typeof hit.cited_by_count === "number" ? hit.cited_by_count : null,
      matchedTitle,
      titleMatched: true,
      paperOaStatus: hit.open_access?.oa_status ?? null,
      paperIsOa: typeof hit.open_access?.is_oa === "boolean" ? hit.open_access.is_oa : null,
      journalIsOa:
        typeof hit.primary_location?.source?.is_oa === "boolean"
          ? hit.primary_location.source.is_oa
          : null,
    };
  } finally {
    clearTimeout(timer);
  }
}
