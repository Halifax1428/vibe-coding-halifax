import { titlesMatch } from "@/lib/openalex";

const BASE = "https://api.crossref.org/works";

export interface CrossrefInfo {
  titleMatched: boolean;
  ambiguous: boolean;
  reason: "matched" | "no-exact-title" | "unsupported-type" | "ambiguous";
  matchedTitle: string | null;
  doi: string | null;
  venue: string | null;
  type: string | null;
  issn: string[];
  publisher: string | null;
  year: number | null;
}

interface CrossrefWork {
  DOI?: string;
  title?: string[];
  type?: string;
  "container-title"?: string[];
  ISSN?: string[];
  publisher?: string;
  "published-print"?: { "date-parts"?: number[][] };
  "published-online"?: { "date-parts"?: number[][] };
}

function publicationYear(work: CrossrefWork): number | null {
  const parts =
    work["published-print"]?.["date-parts"]?.[0] ??
    work["published-online"]?.["date-parts"]?.[0];
  return typeof parts?.[0] === "number" ? parts[0] : null;
}

export async function lookupCrossrefByTitle(title: string): Promise<CrossrefInfo> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const params = new URLSearchParams({
      "query.title": title.slice(0, 180),
      rows: "100",
      select: "DOI,title,type,container-title,ISSN,publisher,published-print,published-online",
    });
    const response = await fetch(`${BASE}?${params}`, {
      headers: { "user-agent": "Haizhou/0.1" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Crossref HTTP ${response.status}`);

    const json = (await response.json()) as { message?: { items?: CrossrefWork[] } };
    const items = json.message?.items ?? [];
    const exactItems = items.filter((item) => titlesMatch(title, item.title?.[0]));
    const eligibleItems = exactItems.filter(
      (item) => item.type === "journal-article" || item.type === "proceedings-article",
    );
    const uniqueEligible = [
      ...new Map(eligibleItems.map((item) => [item.DOI ?? JSON.stringify(item), item])).values(),
    ];
    if (uniqueEligible.length !== 1) {
      return {
        titleMatched: false,
        ambiguous: uniqueEligible.length > 1,
        reason:
          uniqueEligible.length > 1
            ? "ambiguous"
            : exactItems.length > 0
              ? "unsupported-type"
              : "no-exact-title",
        matchedTitle: exactItems[0]?.title?.[0] ?? items[0]?.title?.[0] ?? null,
        doi: null,
        venue: null,
        type: null,
        issn: [],
        publisher: null,
        year: null,
      };
    }

    const hit = uniqueEligible[0];
    return {
      titleMatched: true,
      ambiguous: false,
      reason: "matched",
      matchedTitle: hit.title?.[0] ?? null,
      doi: hit.DOI ?? null,
      venue: hit["container-title"]?.[0] ?? null,
      type: hit.type ?? null,
      issn: hit.ISSN ?? [],
      publisher: hit.publisher ?? null,
      year: publicationYear(hit),
    };
  } finally {
    clearTimeout(timer);
  }
}
