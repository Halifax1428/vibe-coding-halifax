/**
 * arXiv 抓取。
 * 查询固定为 all:facade+AND+cat:cs.CV —— 必须用字面量 '+' 拼 URL，
 * 把冒号编码成 %3A 会让 arXiv 返回 0 条（实测踩过，见 replay/01 踩坑 6）。
 */

export const ARXIV_QUERY = "all:facade+AND+cat:cs.CV";
export const ARXIV_URL = `https://export.arxiv.org/api/query?search_query=${ARXIV_QUERY}&sortBy=submittedDate&sortOrder=descending&max_results=40`;

export interface ArxivPaper {
  arxivId: string;
  title: string;
  abstract: string;
  published: string;
  authors: string[];
}

/** 去掉版本后缀：2610.26729v1 → 2610.26729 */
export function normalizeArxivId(id: string): string {
  return String(id).replace(/v\d+$/, "").trim();
}

function pick(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m ? m[1].trim() : "";
}

export function parseAtom(xml: string): ArxivPaper[] {
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
  const out: ArxivPaper[] = [];

  for (const e of entries) {
    const rawId = pick(e, "id");
    const arxivId = normalizeArxivId(rawId.split("/abs/").pop() ?? "");
    const title = pick(e, "title").replace(/\s+/g, " ");
    const abstract = pick(e, "summary").replace(/\s+/g, " ");
    const published = pick(e, "published");
    const authors = [...e.matchAll(/<name>([^<]+)<\/name>/g)].map((m) => m[1].trim()).slice(0, 8);

    if (!arxivId || !title) continue;
    out.push({ arxivId, title, abstract, published, authors });
  }

  return out;
}

/** 3 次重试 + 60s 超时。arXiv 会限流，不重试基本抓不到。 */
export async function fetchArxiv(): Promise<{ raw: string; papers: ArxivPaper[] }> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const res = await fetch(ARXIV_URL, {
        headers: { "user-agent": "PaperDaily/0.1 (reproducible research demo)" },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = await res.text();
      const papers = parseAtom(raw);
      if (papers.length === 0) throw new Error("返回 0 条（arXiv 偶尔返回空 feed，重试）");
      return { raw, papers };
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 3000 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(
    `arXiv 抓取失败（已重试 3 次）：${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}
