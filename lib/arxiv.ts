/**
 * arXiv 抓取。
 *
 * 查询串不写死：由 settings 表里的「检索方向」决定，用户可在界面上改。
 * 注意：必须用字面量 '+' 拼 URL，把冒号编码成 %3A 会让 arXiv 返回 0 条（实测踩过）。
 */

export interface ArxivPaper {
  arxivId: string;
  title: string;
  abstract: string;
  published: string;
  authors: string[];
  comment: string;
  journalRef: string;
  /** 摘要或 comment 里出现的代码库地址（GitHub / GitLab / HuggingFace） */
  codeUrl: string | null;
  hasCode: boolean;
}

const CODE_RE = /https?:\/\/(?:www\.)?(?:github\.com|gitlab\.com|huggingface\.co)\/[^\s<>"')\]]+/i;

export function buildArxivUrl(query: string, maxResults = 40): string {
  return `https://export.arxiv.org/api/query?search_query=${query}&sortBy=submittedDate&sortOrder=descending&max_results=${maxResults}`;
}

/** 去掉版本后缀：2610.26729v1 → 2610.26729 */
export function normalizeArxivId(id: string): string {
  return String(id).replace(/v\d+$/, "").trim();
}

function pick(block: string, tag: string): string {
  const m = block.match(new RegExp(`<(?:(?:[\\w.-]+):)?${tag}[^>]*>([\\s\\S]*?)</(?:(?:[\\w.-]+):)?${tag}>`));
  return m ? m[1].trim() : "";
}

function decodeXml(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code: string) => {
    if (code[0] !== "#") {
      return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[code.toLowerCase()] ?? entity;
    }
    const point = code[1].toLowerCase() === "x"
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);
    return Number.isInteger(point) && point >= 0 && point <= 0x10ffff
      ? String.fromCodePoint(point)
      : entity;
  });
}

function detectCode(comment: string, abstract: string): string | null {
  const m = CODE_RE.exec(`${comment} ${abstract}`);
  return m ? m[0].replace(/[.,;]+$/, "") : null;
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
    const comment = pick(e, "comment").replace(/\s+/g, " ");
    const journalRef = decodeXml(pick(e, "journal_ref")).replace(/\s+/g, " ");
    const authors = [...e.matchAll(/<name>([^<]+)<\/name>/g)].map((m) => m[1].trim()).slice(0, 8);

    if (!arxivId || !title) continue;

    const codeUrl = detectCode(comment, abstract);
    out.push({
      arxivId,
      title,
      abstract,
      published,
      authors,
      comment,
      journalRef,
      codeUrl,
      hasCode: Boolean(codeUrl),
    });
  }

  return out;
}

/** 3 次重试 + 60s 超时。arXiv 会限流，不重试基本抓不到。 */
export async function fetchArxiv(query: string): Promise<{ raw: string; papers: ArxivPaper[] }> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const res = await fetch(buildArxivUrl(query), {
        headers: { "user-agent": "Haizhou/0.1 (reproducible research demo)" },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = await res.text();
      const papers = parseAtom(raw);
      if (papers.length === 0) {
        throw new Error("返回 0 条（查询串可能不匹配任何论文，或 arXiv 返回空 feed）");
      }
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
