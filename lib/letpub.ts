export interface LetPubInfo {
  matched: boolean;
  journalName: string | null;
  issn: string | null;
  impactFactor: number | null;
  impactFactorLabel: string | null;
  jcrQuartile: "Q1" | "Q2" | "Q3" | "Q4" | null;
  scie: boolean | null;
  journalOa: "yes" | "hybrid" | "no" | null;
  dataYear: string | null;
  journalUrl: string | null;
  status: "matched" | "not-found";
}

function cellText(value: string): string {
  return value
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)));
}

function emptyResult(issn: string): LetPubInfo {
  return {
    matched: false,
    journalName: null,
    issn,
    impactFactor: null,
    impactFactorLabel: null,
    jcrQuartile: null,
    scie: null,
    journalOa: null,
    dataYear: null,
    journalUrl: null,
    status: "not-found",
  };
}

export function parseLetPubSearch(html: string, expectedIssn: string): LetPubInfo {
  const normalizedIssn = expectedIssn.replace(/[^0-9X]/gi, "").toUpperCase();
  const rows = html.match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];

  for (const row of rows) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((match) => match[1]);
    if (cells.length < 7) continue;
    const rowIssn = cellText(cells[0]).replace(/[^0-9X]/gi, "").toUpperCase();
    if (!rowIssn || rowIssn !== normalizedIssn) continue;

    const anchor = cells[1].match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    const journalName = anchor ? cellText(anchor[2]) : cellText(cells[1]).split(/\s+\S+$/)[0];
    const impactFactorLabel = cellText(cells[2]).match(/\bIF\s*:\s*([0-9]+(?:\.[0-9]+)?)/i)?.[1] ?? null;
    const quartileText = cellText(cells[3]);
    const quartileNumber = quartileText.match(/([1-4])\s*区/)?.[1];
    const indexingText = cellText(cells[5]);
    const oaText = cellText(cells[6]).toLowerCase();
    const pageTitle = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
    const dataYear = decodeHtml(pageTitle).match(/(20\d{2}\s*-\s*20\d{2})年/)?.[1]?.replace(/\s/g, "") ?? null;

    return {
      matched: true,
      journalName: journalName || null,
      issn: expectedIssn,
      impactFactor: impactFactorLabel ? Number(impactFactorLabel) : null,
      impactFactorLabel,
      jcrQuartile: quartileNumber ? (`Q${quartileNumber}` as LetPubInfo["jcrQuartile"]) : null,
      scie: /\bSCIE\b/i.test(indexingText),
      journalOa: /\bhybrid\b/i.test(oaText) ? "hybrid" : /\byes\b/i.test(oaText) ? "yes" : /\bno\b/i.test(oaText) ? "no" : null,
      dataYear,
      journalUrl: anchor ? new URL(anchor[1], "https://www.letpub.com.cn/").toString() : null,
      status: "matched",
    };
  }
  return emptyResult(expectedIssn);
}

export async function lookupLetPubByIssn(issn: string): Promise<LetPubInfo> {
  const normalizedIssn = issn.trim();
  if (!/^\d{4}-?\d{3}[\dX]$/i.test(normalizedIssn)) return emptyResult(normalizedIssn);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const params = new URLSearchParams({
      page: "journalapp",
      view: "search",
      searchissn: normalizedIssn,
    });
    const response = await fetch(`https://www.letpub.com.cn/index.php?${params}`, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; Haizhou/0.1; journal metadata lookup)" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`LetPub HTTP ${response.status}`);
    return parseLetPubSearch(await response.text(), normalizedIssn);
  } finally {
    clearTimeout(timer);
  }
}
