/**
 * 折半筛选的纯函数层：分组、描述、收敛判断。
 * 全部确定性（不随机），这样同输入必得同输出 —— 见 docs/11 第 3 节。
 */

export interface HalvingPaper {
  id: number;
  arxivId: string;
  title: string;
  abstract: string;
  published: string;
}

export interface HalfInfo {
  side: "A" | "B";
  ids: number[];
  reps: { id: number; arxivId: string; title: string; published: string }[];
  features: string[];
}

const STOP = new Set([
  "with", "from", "for", "and", "the", "via", "using", "based", "towards", "toward",
  "into", "a", "an", "of", "on", "in", "to", "is", "are", "we", "by", "as", "at",
  "this", "that", "our", "its", "it", "can", "be", "not", "more", "than",
]);

function keywords(texts: string[], n = 3): string[] {
  const freq = new Map<string, number>();
  for (const t of texts) {
    for (const raw of t.toLowerCase().split(/[^a-z0-9-]+/)) {
      if (raw.length < 4 || STOP.has(raw)) continue;
      freq.set(raw, (freq.get(raw) ?? 0) + 1);
    }
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([w]) => w);
}

/**
 * 确定性二分：按 id 排序后奇偶交错。
 * 不用随机 —— 随机会让"复现"失效。
 */
export function splitHalves(papers: HalvingPaper[]): { A: HalvingPaper[]; B: HalvingPaper[] } {
  const sorted = [...papers].sort((a, b) => a.id - b.id);
  const A: HalvingPaper[] = [];
  const B: HalvingPaper[] = [];
  sorted.forEach((p, i) => (i % 2 === 0 ? A : B).push(p));
  return { A, B };
}

export function describeHalf(papers: HalvingPaper[], side: "A" | "B"): HalfInfo {
  const years = papers.map((p) => p.published.slice(0, 4)).filter(Boolean).sort();
  const yearText =
    years.length === 0 ? "—" : years[0] === years[years.length - 1] ? years[0] : `${years[0]}–${years[years.length - 1]}`;

  const benchmarkCount = papers.filter((p) =>
    /benchmark|dataset|evaluation|baseline/i.test(`${p.title} ${p.abstract}`),
  ).length;

  const kws = keywords(papers.map((p) => `${p.title} ${p.abstract}`));

  const features = [
    `${papers.length} 篇`,
    `年份 ${yearText}`,
    benchmarkCount > 0 ? `${benchmarkCount} 篇提到 benchmark/dataset` : "未提到 benchmark",
    kws.length > 0 ? `关键词：${kws.join("、")}` : "关键词：—",
  ];

  const reps = papers
    .slice()
    .sort((a, b) => b.published.localeCompare(a.published))
    .slice(0, 3)
    .map((p) => ({
      id: p.id,
      arxivId: p.arxivId,
      title: p.title,
      published: p.published,
    }));

  return { side, ids: papers.map((p) => p.id), reps, features };
}

/** 收敛阈值：剩余 ≤ 3 篇即认为可以进入人工筛选 */
export const CONVERGE_AT = 3;

export function isConverged(remainingCount: number): boolean {
  return remainingCount <= CONVERGE_AT;
}

export function parseIds(json: string): number[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x) => typeof x === "number") : [];
  } catch {
    return [];
  }
}
