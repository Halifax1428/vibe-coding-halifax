/**
 * OpenAlex 权威补全：拿 venue 与引用数。
 * 必须用 filter=title.search: —— 用 search= 会混入无关高引论文（实测踩过）。
 */

const BASE = "https://api.openalex.org/works";

export interface OpenAlexInfo {
  venue: string | null;
  citedBy: number | null;
  matchedTitle: string | null;
  titleMatched: boolean;
}

interface OpenAlexWork {
  title?: string;
  cited_by_count?: number;
  primary_location?: { source?: { display_name?: string } | null } | null;
}

export function normalizePaperTitle(title: string): string {
  return title.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function titlesMatch(expected: string, candidate: string | null | undefined): boolean {
  if (!candidate?.trim()) return false;
  return normalizePaperTitle(expected) === normalizePaperTitle(candidate);
}

export async function lookupByTitle(title: string): Promise<OpenAlexInfo> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const url = `${BASE}?filter=${encodeURIComponent(`title.search:${title.slice(0, 180)}`)}&per_page=1&select=title,cited_by_count,primary_location`;
    const res = await fetch(url, {
      headers: { "user-agent": "Haizhou/0.1 (mailto:noreply@example.com)" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = (await res.json()) as { results?: OpenAlexWork[] };
    const hit = json.results?.[0];
    if (!hit) return { venue: null, citedBy: null, matchedTitle: null, titleMatched: false };

    const matchedTitle = hit.title ?? null;
    const titleMatched = titlesMatch(title, matchedTitle);
    if (!titleMatched) {
      return { venue: null, citedBy: null, matchedTitle, titleMatched: false };
    }

    return {
      venue: hit.primary_location?.source?.display_name ?? null,
      citedBy: typeof hit.cited_by_count === "number" ? hit.cited_by_count : null,
      matchedTitle,
      titleMatched: true,
    };
  } finally {
    clearTimeout(timer);
  }
}
