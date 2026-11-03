/**
 * 文本与偏好工具。
 * 全部确定性（无随机、无外部依赖），保证同一输入必得同一输出 —— 见 docs/11 第 3 节。
 */

const STOP = new Set([
  "with", "from", "for", "and", "the", "via", "using", "based", "towards", "toward",
  "into", "a", "an", "of", "on", "in", "to", "is", "are", "we", "by", "as", "at",
  "this", "that", "our", "its", "it", "can", "be", "not", "more", "than", "also",
  "such", "these", "those", "which", "their", "have", "has", "was", "were", "will",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
}

export function topKeywords(texts: string[], n = 3): string[] {
  const freq = new Map<string, number>();
  for (const t of texts) {
    for (const w of tokenize(t)) freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([w]) => w);
}

export interface Tag {
  tag: string;
  weight: number;
}

/**
 * 领域词表：画像标签只从这里选。
 * 为什么不用全文词频：摘要里的高频词常是 "candidate / three / model" 这类泛学术词，
 * 做出来的画像毫无辨识度；而且会混进 point（点云），与本题"排除点云与 3D"的范围冲突。
 */
const DOMAIN_TERMS = [
  "facade", "segmentation", "building", "aerial", "street", "urban",
  "benchmark", "dataset", "diffusion", "transformer", "parsing", "window",
  "damage", "remote", "satellite", "reconstruction", "geometry", "texture",
  "crack", "energy", "thermal", "synthetic", "annotation", "transfer",
];

/**
 * 从决策历史提炼画像。
 * 领域词在 chosen 里出现加分、在 eliminated 里出现减分；净值归一化到 5-100。
 */
export function deriveTags(
  chosenTexts: string[],
  eliminatedTexts: string[],
  limit = 8,
): Tag[] {
  const score = new Map<string, number>();
  const countIn = (texts: string[], term: string) =>
    texts.reduce((acc, t) => acc + (t.toLowerCase().includes(term) ? 1 : 0), 0);

  for (const term of DOMAIN_TERMS) {
    const pos = countIn(chosenTexts, term);
    if (pos === 0) continue;
    const neg = countIn(eliminatedTexts, term);
    const net = pos - neg;
    if (net > 0) score.set(term, net);
  }

  const entries = [...score.entries()];
  if (entries.length === 0) return [];

  const max = Math.max(...entries.map(([, v]) => v));
  return entries
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag, v]) => ({ tag, weight: Math.max(5, Math.round((v / max) * 100)) }));
}

/** 论文与画像的匹配度：命中标签权重之和，归一化到 0-100 */
export function matchScore(text: string, tags: Tag[]): number {
  if (tags.length === 0) return 0;
  const words = new Set(tokenize(text));
  let hit = 0;
  let total = 0;
  for (const t of tags) {
    total += t.weight;
    if (words.has(t.tag)) hit += t.weight;
  }
  if (total === 0) return 0;
  return Math.round((hit / total) * 100);
}

/**
 * 探索推荐：挑匹配度最低但"看起来还行"的几篇。
 * 这是 80/20 里的 20% —— 故意不给偏好最高的，避免信息茧房（docs/04 方案 D）。
 */
export function pickExploration<T extends { id: number }>(
  items: { item: T; text: string }[],
  tags: Tag[],
  n = 2,
): T[] {
  if (items.length === 0) return [];
  return items
    .map(({ item, text }) => ({ item, score: matchScore(text, tags) }))
    .sort((a, b) => a.score - b.score || a.item.id - b.item.id)
    .slice(0, n)
    .map((x) => x.item);
}

export function parseTags(json: string): Tag[] {
  try {
    const v = JSON.parse(json) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((x): x is { tag: string; weight: number } =>
        Boolean(x && typeof x === "object" && "tag" in x && "weight" in x),
      )
      .map((x) => ({ tag: String(x.tag), weight: Math.max(0, Math.min(100, Number(x.weight) || 0)) }))
      .filter((x) => x.tag.length > 0)
      .slice(0, 20);
  } catch {
    return [];
  }
}
