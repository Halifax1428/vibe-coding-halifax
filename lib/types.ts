// 海洲 核心数据类型
// 单一真相源：数据库表结构与此处类型一一对应，改动必须同步 docs/10 对应切片

export type PaperStatus = "inbox" | "shortlisted" | "kept" | "dropped";

export interface Paper {
  id: number;
  /** arXiv 编号，去掉版本后缀（如 2610.26729），用于去重 */
  arxivId: string;
  title: string;
  abstract: string;
  /** ISO 时间字符串，arXiv 原始 published */
  published: string;
  authors: string[];
  status: PaperStatus;
  source: string;
  /** OpenAlex 补全，S7 才有值 */
  venue: string | null;
  citedBy: number | null;
  /** S4 打分结果，0-100 */
  relevance: number | null;
  createdAt: string;
}

/** 一行 = 一次模型调用，用于 REPLAY 回放（见 docs/11） */
export interface LlmCall {
  id: number;
  promptHash: string;
  model: string;
  request: string;
  response: string;
  createdAt: string;
  replayable: number;
}

/** 一行 = 一次外部抓取，用于离线快照 */
export interface FetchSnapshot {
  id: number;
  source: "arxiv" | "openalex" | "crossref" | "letpub";
  queryHash: string;
  response: string;
  fetchedAt: string;
}

/** 切片状态，供总览页展示（S1-S11，见 docs/10） */
export interface SliceInfo {
  id: string;
  name: string;
  hours: number;
  status: "done" | "doing" | "todo" | "optional";
  note: string;
}
