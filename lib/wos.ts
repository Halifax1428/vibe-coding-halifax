import { normalizePaperTitle } from "@/lib/openalex";

export type WosMatchMethod = "doi" | "title" | "unmatched" | "conflict";

export interface WosRisRecord {
  title: string;
  normalizedTitle: string;
  doi: string | null;
  accessionNumber: string | null;
  collection: string | null;
  categories: string[];
  sourceName: string | null;
  publicationYear: number | null;
  citedBy: number | null;
  documentType: string | null;
}

export interface ParsedWosRis {
  records: WosRisRecord[];
  skipped: number;
}

function first(fields: Map<string, string[]>, ...tags: string[]): string | null {
  for (const tag of tags) {
    const value = fields.get(tag)?.find((item) => item.trim().length > 0);
    if (value) return value.trim();
  }
  return null;
}

function values(fields: Map<string, string[]>, ...tags: string[]): string[] {
  return tags.flatMap((tag) => fields.get(tag) ?? []).map((value) => value.trim()).filter(Boolean);
}

export function normalizeDoi(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .match(/10\.\d{4,9}\/[-._;()/:a-z0-9]+/i);
  return match?.[0].replace(/[.,;]+$/, "").toLowerCase() ?? null;
}

function normalizeAccessionNumber(value: string | null): string | null {
  if (!value) return null;
  const match = value.trim().match(/(?:WOS:)?([A-Z0-9]{10,})/i);
  return match ? `WOS:${match[1].toUpperCase()}` : value.trim().slice(0, 120);
}

function toYear(value: string | null): number | null {
  const match = value?.match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : null;
}

function toNonNegativeInteger(value: string | null): number | null {
  const match = value?.replace(/,/g, "").match(/\d+/);
  return match ? Number(match[0]) : null;
}

function appendField(fields: Map<string, string[]>, tag: string, value: string) {
  const existing = fields.get(tag) ?? [];
  existing.push(value.trim());
  fields.set(tag, existing);
}

function parseRisBlocks(text: string): Map<string, string[]>[] {
  const records: Map<string, string[]>[] = [];
  let fields = new Map<string, string[]>();
  let currentTag: string | null = null;

  const finish = () => {
    if (fields.size > 0) records.push(fields);
    fields = new Map<string, string[]>();
    currentTag = null;
  };

  for (const rawLine of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = rawLine.replace(/\r$/, "");
    const tagged = line.match(/^([A-Z0-9]{2})\s{0,2}-\s?(.*)$/);
    if (tagged) {
      const [, tag, value] = tagged;
      if (tag === "ER") {
        finish();
        continue;
      }
      appendField(fields, tag, value);
      currentTag = tag;
      continue;
    }
    if (/^\s+/.test(line) && currentTag) {
      const items = fields.get(currentTag);
      if (items?.length) items[items.length - 1] = `${items[items.length - 1]} ${line.trim()}`.trim();
    }
  }
  finish();
  return records;
}

function parseRecord(fields: Map<string, string[]>): WosRisRecord | null {
  const title = first(fields, "TI", "T1");
  if (!title) return null;
  const normalizedTitle = normalizePaperTitle(title);
  if (!normalizedTitle) return null;

  return {
    title,
    normalizedTitle,
    doi: normalizeDoi(first(fields, "DO", "M3")),
    accessionNumber: normalizeAccessionNumber(first(fields, "UT", "AN")),
    collection: first(fields, "DB"),
    // RIS 的 SC=Research Areas、SI=Special Issue，均不是 SCIE/SSCI 等索引。
    // 只保留 WC/SC 分类字段，不能据此推断收录索引。
    categories: [...new Set(values(fields, "WC", "SC"))],
    sourceName: first(fields, "T2", "JF", "JO"),
    publicationYear: toYear(first(fields, "PY", "Y1", "DA")),
    citedBy: toNonNegativeInteger(first(fields, "TC")),
    documentType: first(fields, "TY"),
  };
}

/**
 * 仅解析 RIS 常见二字标签。原始 WoS 导出文件不会写进数据库；
 * 导入后只留精确关联、核验与审计所需的最小字段。
 */
export function parseWosRis(text: string): ParsedWosRis {
  const blocks = parseRisBlocks(text);
  const records = blocks.map(parseRecord).filter((record): record is WosRisRecord => record !== null);
  return { records, skipped: blocks.length - records.length };
}

export function wosSearchUrl(title: string): string {
  const query = `TI=(${title.replace(/[()"]/g, " ").trim()})`;
  return `https://www.webofscience.com/wos/woscc/basic-search?query=${encodeURIComponent(query)}`;
}
