"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ModeSwitch } from "@/components/ModeSwitch";
import { useMode } from "@/lib/useMode";

interface Paper {
  id: number;
  arxivId: string;
  source: "arxiv" | "openalex" | string;
  title: string;
  published: string;
  venue: string | null;
  venueEnrichmentStatus: string;
  evidence: {
    status:
      | "verified-journal"
      | "journal-metrics-pending"
      | "verified-conference"
      | "source-traceable"
      | "preprint-only"
      | "pending"
      | "no-venue"
      | "unmatched"
      | "conflict";
    label: string;
    reason: string;
    publicationKind: "journal" | "conference" | "preprint-or-unverified";
    priority: "high" | "review" | "pending";
    crossrefStatus: "pending" | "matched" | "no-venue" | "unmatched";
    openalexStatus: "pending" | "matched" | "no-venue" | "unmatched";
    venueConflict: boolean;
    wosMatched: boolean;
  };
  publication: {
    doi: string | null;
    type: string | null;
    venue: string | null;
    issn: string[];
    publisher: string | null;
    year: number | null;
    crossrefStatus: "pending" | "matched" | "no-venue" | "unmatched";
    openalexStatus: "pending" | "matched" | "no-venue" | "unmatched";
    venueConflict: boolean;
  };
  journalMetrics: {
    status: string;
    journalName: string | null;
    impactFactor: number | null;
    impactFactorLabel: string | null;
    jcrQuartile: "Q1" | "Q2" | "Q3" | "Q4" | null;
    scie: boolean | null;
    journalOa: "yes" | "hybrid" | "no" | null;
    dataYear: string | null;
    journalUrl: string | null;
    paperOaStatus: string | null;
    paperIsOa: boolean | null;
    journalIsOa: boolean | null;
  };
  wos: {
    matched: true;
    matchMethod: "doi" | "title";
    collection: string | null;
    categories: string[];
    accessionNumber: string | null;
    sourceName: string | null;
    publicationYear: number | null;
    citedBy: number | null;
    documentType: string | null;
    importedAt: string;
  } | null;
  status: string;
  hasCode: boolean;
  codeUrl: string | null;
}

interface Settings {
  topic: string;
  openAlexQuery: string;
  arxivQuery: string;
  preferCode: boolean;
  sources?: Record<string, { enabled: boolean; note: string }>;
}

interface ApiData {
  mode: "replay" | "live";
  count: number;
  stats: Record<string, number>;
  evidenceStats: Record<string, number>;
  pendingVerification: number;
  verificationQueueCount: number;
  wosImportCount: number;
  papers: Paper[];
}

function enrichmentFailureText(failed: number, failedSources: number): string {
  if (!failed) return "";
  if (failedSources) {
    return `${failed} 篇论文失败（${failedSources} 次来源调用失败，可重试）`;
  }
  return `${failed} 篇论文处理失败，可重试`;
}

const STATUS_STYLE: Record<string, string> = {
  inbox: "bg-zinc-100 text-zinc-700 ring-zinc-500/25",
  shortlisted: "bg-sky-50 text-sky-700 ring-sky-200",
  kept: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  dropped: "bg-red-50 text-red-700/80 ring-red-500/25",
};

const STATUS_LABEL: Record<string, string> = {
  inbox: "待读",
  shortlisted: "候选",
  kept: "已入库",
  dropped: "已弃",
};

const EVIDENCE_STYLE: Record<Paper["evidence"]["status"], string> = {
  "verified-journal": "bg-emerald-50 text-emerald-700 ring-emerald-200",
  "verified-conference": "bg-indigo-50 text-indigo-700 ring-indigo-200",
  "journal-metrics-pending": "bg-violet-50 text-violet-700 ring-violet-200",
  "source-traceable": "bg-sky-50 text-sky-700 ring-sky-200",
  "preprint-only": "bg-zinc-100 text-zinc-700 ring-zinc-200",
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  "no-venue": "bg-amber-50 text-amber-800 ring-amber-200",
  unmatched: "bg-amber-50 text-amber-800 ring-amber-200",
  conflict: "bg-red-50 text-red-700 ring-red-200",
};

export default function PapersPage() {
  const [data, setData] = useState<ApiData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [keyword, setKeyword] = useState("");
  const [mode] = useMode();
  const [fetching, setFetching] = useState(false);
  const [wosImporting, setWosImporting] = useState(false);
  const wosFileRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<string | null>(null);

  // 检索方向（可改）：从 settings 读，改完立即影响下一次抓取
  const [settings, setSettings] = useState<Settings | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [topicDraft, setTopicDraft] = useState("");
  const [openAlexQueryDraft, setOpenAlexQueryDraft] = useState("");
  const [arxivQueryDraft, setArxivQueryDraft] = useState("");
  const [preferCodeDraft, setPreferCodeDraft] = useState(true);
  const [onlyCode, setOnlyCode] = useState(false);
  const [quartileFilter, setQuartileFilter] = useState<"all" | "Q1" | "Q1-Q2" | "Q1-Q3" | "Q4" | "missing">("all");
  const [scieFilter, setScieFilter] = useState<"all" | "scie" | "not-scie" | "unknown">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "journal" | "conference" | "preprint-or-unverified">("all");
  const [evidenceFilter, setEvidenceFilter] = useState<
    "priority" | "verified-journal" | "verified-conference" | "journal-metrics-pending" | "needs-review" | "all"
  >("priority");

  useEffect(() => {
    let alive = true;
    fetch("/api/settings")
      .then((r) => r.json())
      .then((s: Settings) => {
        if (!alive) return;
        setSettings(s);
        setTopicDraft(s.topic);
        setOpenAlexQueryDraft(s.openAlexQuery);
        setArxivQueryDraft(s.arxivQuery);
        setPreferCodeDraft(s.preferCode);
        setOnlyCode(s.preferCode);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function saveSettings() {
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          topic: topicDraft,
          openAlexQuery: openAlexQueryDraft,
          arxivQuery: arxivQueryDraft,
          preferCode: preferCodeDraft,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setSettings((prev) => (prev ? { ...prev, ...body } : prev));
      setShowSettings(false);
      setToast(`检索方向已更新：${body.topic}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingSettings(false);
    }
  }

  async function refresh(source: "openalex" | "arxiv") {
    if (fetching || mode !== "live") return;
    setFetching(true);
    try {
      const res = await fetch("/api/fetch-papers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, source }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      let enrichmentNote = "";
      if (mode === "live" && Array.isArray(body.addedIds) && body.addedIds.length > 0) {
        const enrichment = await runEnrichmentQueue(body.addedIds, 6);
        enrichmentNote =
          enrichment.checked > 0
            ? `；已尝试核验新增论文 ${enrichment.checked} 篇${enrichment.remaining ? `，剩余 ${enrichment.remaining} 篇待继续` : ""}${enrichmentFailureText(enrichment.failed, enrichment.failedSources) ? `，${enrichmentFailureText(enrichment.failed, enrichment.failedSources)}` : ""}`
            : "";
      }
      setToast(
        body.added > 0
          ? `${body.sourceLabel}新增 ${body.added} 篇（共 ${body.total} 篇，${body.resultSource === "live" ? "实时查询" : "离线快照"}）${body.duplicateTitles ? `；标题去重 ${body.duplicateTitles} 篇` : ""}${enrichmentNote}`
          : `${body.sourceLabel}没有新论文（共 ${body.total} 篇）`,
      );
      const listRes = await fetch("/api/papers");
      const listBody = await listRes.json();
      if (listRes.ok) setData(listBody);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  }

  async function runEnrichmentQueue(paperIds: number[] | undefined, maxBatches: number) {
    let checked = 0;
    let failed = 0;
    let failedSources = 0;
    let remaining = 0;
    for (let batch = 0; batch < maxBatches; batch += 1) {
      const res = await fetch("/api/enrich", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "live", limit: 8, paperIds }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      checked += body.checked ?? 0;
      failed += body.failed ?? 0;
      failedSources += body.failedSources ?? 0;
      remaining = body.remaining ?? 0;
      if (!body.hasMore || !body.checked || body.failed === body.checked) break;
    }
    return { checked, failed, failedSources, remaining };
  }

  async function enrich() {
    if (fetching || mode !== "live") return;
    setFetching(true);
    try {
      const body = await runEnrichmentQueue(undefined, 5);
      setToast(
        body.checked === 0
          ? "没有待核验论文；可继续抓取新论文"
          : `已尝试核验 ${body.checked} 篇${body.remaining ? `，仍有 ${body.remaining} 篇可继续` : ""}${enrichmentFailureText(body.failed, body.failedSources) ? `；${enrichmentFailureText(body.failed, body.failedSources)}` : ""}`,
      );
      const listRes = await fetch("/api/papers");
      const listBody = await listRes.json();
      if (listRes.ok) setData(listBody);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  }

  async function importWos() {
    const file = wosFileRef.current?.files?.[0];
    if (!file || wosImporting) return;
    setWosImporting(true);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const res = await fetch("/api/wos/import", { method: "POST", body: formData });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setToast(
        `WoS 导入 ${body.imported} 条：DOI 精确关联 ${body.matchedDoi} 条，标题精确关联 ${body.matchedTitle} 条，未关联 ${body.unmatched} 条，冲突 ${body.conflicts} 条。`,
      );
      if (wosFileRef.current) wosFileRef.current.value = "";
      const listRes = await fetch("/api/papers");
      const listBody = await listRes.json();
      if (listRes.ok) setData(listBody);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWosImporting(false);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let alive = true;
    fetch("/api/papers")
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (alive) setData(body);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const papers = useMemo(() => {
    const list = (data?.papers ?? []).filter((p) => {
      if (onlyCode && !p.hasCode) return false;
      if (typeFilter !== "all" && p.evidence.publicationKind !== typeFilter) return false;
      if (scieFilter === "scie" && p.journalMetrics.scie !== true) return false;
      if (scieFilter === "not-scie" && p.journalMetrics.scie !== false) return false;
      if (scieFilter === "unknown" && p.journalMetrics.scie !== null) return false;
      if (quartileFilter === "Q1" && p.journalMetrics.jcrQuartile !== "Q1") return false;
      if (
        quartileFilter === "Q1-Q2" &&
        p.journalMetrics.jcrQuartile !== "Q1" &&
        p.journalMetrics.jcrQuartile !== "Q2"
      ) return false;
      if (
        quartileFilter === "Q1-Q3" &&
        p.journalMetrics.jcrQuartile !== "Q1" &&
        p.journalMetrics.jcrQuartile !== "Q2" &&
        p.journalMetrics.jcrQuartile !== "Q3"
      ) return false;
      if (quartileFilter === "Q4" && p.journalMetrics.jcrQuartile !== "Q4") return false;
      if (quartileFilter === "missing" && p.journalMetrics.jcrQuartile !== null) return false;
      if (
        evidenceFilter === "priority" &&
        !(
          p.evidence.status === "verified-conference" ||
          (p.evidence.status === "verified-journal" &&
            (p.journalMetrics.jcrQuartile === "Q1" || p.journalMetrics.jcrQuartile === "Q2"))
        )
      ) return false;
      if (evidenceFilter === "verified-journal" && p.evidence.status !== "verified-journal") return false;
      if (evidenceFilter === "verified-conference" && p.evidence.status !== "verified-conference") return false;
      if (evidenceFilter === "journal-metrics-pending" && p.evidence.status !== "journal-metrics-pending") return false;
      if (
        evidenceFilter === "needs-review" &&
        !["source-traceable", "preprint-only", "pending", "no-venue", "unmatched", "conflict"].includes(p.evidence.status)
      ) return false;
      return true;
    });
    const k = keyword.trim().toLowerCase();
    if (!k) return list;
    return list.filter(
      (p) => p.title.toLowerCase().includes(k) || p.arxivId.toLowerCase().includes(k),
    );
  }, [data, keyword, onlyCode, quartileFilter, scieFilter, typeFilter, evidenceFilter]);

  function identifierLabel(paper: Pick<Paper, "arxivId" | "source">): string {
    if (paper.source === "openalex") return paper.arxivId.replace(/^openalex:/, "OpenAlex ");
    if (paper.source === "arxiv") return `arXiv ${paper.arxivId}`;
    return paper.arxivId;
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="mb-6 flex items-center gap-2 text-sm">
        <Link
          href="/"
          className="rounded-md px-2 py-1 text-zinc-400 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        >
          ← 返回
        </Link>
        <span className="text-zinc-700">/</span>
        <span className="text-zinc-700">全部论文</span>
      </nav>

      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-zinc-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">全部论文</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {loading ? "读取中…" : error ? "读取失败" : `共 ${data?.count ?? 0} 篇，多源论文库`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeSwitch compact />
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className="rounded-lg border border-sky-600 bg-transparent px-3 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            检索方向{settings ? `：${settings.topic}` : ""}
          </button>
          <button
            type="button"
            onClick={() => void enrich()}
            disabled={fetching || mode !== "live"}
            title={mode !== "live" ? "切换到实时模式后才能查询外部出版信息" : undefined}
            className="rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
          >
            {fetching
              ? "核验中…"
              : data?.verificationQueueCount
                ? `继续核验（${data.verificationQueueCount}）`
                : "补全来源与指标"}
          </button>
          <button
            type="button"
            onClick={() => void refresh("arxiv")}
            disabled={fetching || mode !== "live"}
            title={mode !== "live" ? "切换到实时模式后才能补充 arXiv 预印本" : undefined}
            className="rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {fetching ? "检索中…" : "补充 arXiv"}
          </button>
          <button
            type="button"
            onClick={() => void refresh("openalex")}
            disabled={fetching || mode !== "live"}
            title={mode !== "live" ? "切换到实时模式后才能检索 OpenAlex 正式论文" : undefined}
            className="rounded-lg border border-sky-600 bg-transparent px-3 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {fetching ? "检索中…" : "刷新正式论文"}
          </button>
        </div>
      </header>
      {mode !== "live" && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
          当前为离线模式：正式论文刷新、arXiv 补充与来源/指标核验均已禁用，不会请求 OpenAlex、arXiv、Crossref 或 LetPub。切换到实时模式后可手动触发。
        </p>
      )}
      <section className="mt-4 rounded-xl border border-cyan-200 bg-cyan-50 p-3 text-xs leading-relaxed text-cyan-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium">Web of Science 本地核验</p>
            <p className="mt-1">
              已导入 {data?.wosImportCount ?? 0} 份 RIS。项目不接管 WoS 登录、密码或 Cookie；请在机构账号下导出 RIS 后导入，原始文件不会存入数据库。
            </p>
          </div>
          <a
            href="https://www.webofscience.com/wos/woscc/basic-search"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 underline underline-offset-2"
          >
            打开 WoS 检索 ↗
          </a>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={wosFileRef}
            type="file"
            accept=".ris,text/plain"
            aria-label="选择 Web of Science RIS 文件"
            disabled={wosImporting}
            className="max-w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-white file:px-2 file:py-1 file:text-cyan-800 file:ring-1 file:ring-cyan-200"
          />
          <button
            type="button"
            onClick={() => void importWos()}
            disabled={wosImporting}
            className="rounded-lg border border-cyan-700 bg-transparent px-3 py-1.5 text-sm text-cyan-800 transition-colors hover:bg-cyan-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {wosImporting ? "导入 WoS 证据中…" : "导入 WoS RIS"}
          </button>
        </div>
        <p className="mt-2 text-[11px] text-cyan-800">
          当前支持 RIS（≤5 MB）。关联顺序：DOI 精确匹配 → 规范化标题完全一致；多候选不自动合并。离线模式也允许本地导入，不会发出任何 WoS 网络请求。
        </p>
      </section>

      {showSettings && (
        <section className="mt-4 rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-medium text-zinc-900">检索方向</h2>
          <p className="mt-1 text-xs text-zinc-500">
            OpenAlex 是主检索入口，arXiv 仅补充预印本。保存后分别影响对应按钮，不会修改已有论文。
          </p>

          <label className="mt-3 block text-xs text-zinc-600">
            方向名称
            <input
              value={topicDraft}
              onChange={(e) => setTopicDraft(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
              placeholder="例如：建筑立面图像分割"
            />
          </label>

          <label className="mt-3 block text-xs text-zinc-600">
            OpenAlex 主检索词
            <input
              value={openAlexQueryDraft}
              onChange={(e) => setOpenAlexQueryDraft(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
              placeholder="building facade segmentation"
            />
          </label>
          <p className="mt-1 text-[11px] text-zinc-500">
            例：<code>building facade segmentation</code> · <code>urban scene parsing</code> · <code>building facade dataset</code>
          </p>

          <label className="mt-3 block text-xs text-zinc-600">
            arXiv 预印本补充查询串
            <input
              value={arxivQueryDraft}
              onChange={(e) => setArxivQueryDraft(e.target.value)}
              className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
              placeholder="all:facade+AND+cat:cs.CV"
            />
          </label>
          <p className="mt-1 text-[11px] text-zinc-500">
            例：<code>all:facade+AND+cat:cs.CV</code> · <code>all:&quot;building+facade&quot;+AND+cat:cs.CV</code>。预印本不是正式发表证明。
          </p>

          <label className="mt-3 flex items-center gap-2 text-xs text-zinc-700">
            <input
              type="checkbox"
              checked={preferCodeDraft}
              onChange={(e) => setPreferCodeDraft(e.target.checked)}
              className="h-4 w-4 accent-sky-500"
            />
            优先展示有公开代码库的论文（默认开启）
          </label>

          <div className="mt-3 rounded-lg bg-zinc-50 p-3 text-[11px] leading-relaxed text-zinc-600">
            <p className="font-medium text-zinc-800">数据源现状</p>
            <p>· OpenAlex：主检索入口，返回正式论文元数据、venue、引用数、OA 与稳定 Work ID。</p>
            <p>· arXiv：预印本补充，含摘要与 comment，可识别 GitHub / GitLab / HuggingFace 代码链接。</p>
            <p>· Crossref：按精确标题核对 DOI、出版来源、类型、ISSN、出版社和出版年。</p>
            <p>· Crossref 与 OpenAlex 结果不一致时保留差异，不自动选边。</p>
            <p>· LetPub：仅用 Crossref 精确匹配期刊 ISSN 查询，展示 IF、JCR 分区、SCIE 与期刊 OA，并注明来源和数据年份，需人工核对。</p>
            <p>· OpenAlex：按精确论文标题补充论文 OA；论文 OA 与期刊 OA 分开显示。会议不适用期刊 JIF/JCR。</p>
            <p>
              · 无 ISSN、无唯一匹配或查询失败时不猜测，详情页仍提供 LetPub 人工核对入口。
            </p>
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void saveSettings()}
              disabled={savingSettings}
              className="rounded-lg border border-sky-600 bg-transparent px-3 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50"
            >
              {savingSettings ? "保存中…" : "保存"}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="rounded-lg border border-zinc-300 bg-transparent px-3 py-1.5 text-sm text-zinc-600 transition-colors hover:bg-zinc-100"
            >
              取消
            </button>
          </div>
        </section>
      )}

      <section className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600">
        <p className="font-medium text-zinc-800">阅读优先级与证据标准</p>
        <p className="mt-1">默认只显示：SCIE 且 JCR Q1–Q2 的已核验期刊，以及有 DOI、会议/论文集名称和出版年的已核验会议。</p>
        <p>JCR 分区仅适用于期刊；SCIE 是收录状态，不是分区。预印本、冲突和未精确匹配记录保留在“待人工核验”，不会被伪装成低质量或正式发表。</p>
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="按标题或 arXiv 编号过滤…"
          className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 placeholder:text-zinc-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
        />
        <button
          type="button"
          onClick={() => setOnlyCode((v) => !v)}
          aria-pressed={onlyCode}
          className={`shrink-0 rounded-lg border px-3 py-2 text-sm transition-colors ${
            onlyCode
              ? "border-emerald-600 bg-transparent text-emerald-700"
              : "border-zinc-300 bg-transparent text-zinc-600 hover:bg-zinc-100"
          }`}
        >
          {onlyCode ? "只看有代码 ✓" : "只看有代码"}
        </button>
        <select
          aria-label="按阅读优先级筛选"
          value={evidenceFilter}
          onChange={(event) => setEvidenceFilter(event.target.value as typeof evidenceFilter)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-700 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
        >
          <option value="priority">优先阅读（严选期刊 + 会议）</option>
          <option value="verified-journal">全部已核验期刊</option>
          <option value="verified-conference">已核验会议</option>
          <option value="journal-metrics-pending">期刊指标待核验</option>
          <option value="needs-review">待人工核验 / 预印本</option>
          <option value="all">全部证据状态</option>
        </select>
        <select
          aria-label="按文献类型筛选"
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-700 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
        >
          <option value="all">全部类型</option>
          <option value="journal">期刊</option>
          <option value="conference">会议</option>
          <option value="preprint-or-unverified">预印本 / 未核验</option>
        </select>
        <select
          aria-label="按 SCIE 状态筛选"
          value={scieFilter}
          onChange={(event) => setScieFilter(event.target.value as typeof scieFilter)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-700 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
        >
          <option value="all">全部 SCIE 状态</option>
          <option value="scie">仅 SCIE</option>
          <option value="not-scie">已核验非 SCIE</option>
          <option value="unknown">SCIE 待核验</option>
        </select>
        <select
          aria-label="按 JCR 分区筛选"
          value={quartileFilter}
          onChange={(event) => setQuartileFilter(event.target.value as typeof quartileFilter)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-700 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
        >
          <option value="all">全部 JCR 分区</option>
          <option value="Q1">仅 JCR Q1</option>
          <option value="Q1-Q2">JCR Q1–Q2</option>
          <option value="Q1-Q3">JCR Q1–Q3</option>
          <option value="Q4">仅 JCR Q4</option>
          <option value="missing">JCR 待核验 / 不适用</option>
        </select>
      </div>

      {loading && (
        <ul className="mt-5 space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="h-20 animate-pulse rounded-xl bg-zinc-100" />
          ))}
        </ul>
      )}

      {error && (
        <div className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
          读取失败：{error}
          <span className="ml-2 text-red-400/70">
            （先在终端运行 <code className="font-mono">npm run seed</code>）
          </span>
        </div>
      )}

      {!loading && !error && papers.length === 0 && (
        <div className="mt-10 rounded-xl border border-dashed border-zinc-200 px-6 py-12 text-center">
          <p className="text-sm text-zinc-400">还没有论文</p>
          <p className="mt-1 text-xs text-zinc-400">点右上角「刷新正式论文」检索，或先运行 npm run seed</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg border border-sky-600 bg-transparent px-4 py-1.5 text-sm text-sky-700 transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
          >
            重新加载
          </button>
        </div>
      )}

      {!loading && !error && papers.length > 0 && (
        <ul className="mt-5 space-y-2">
          {papers.map((p) => (
            <li key={p.id}>
              <Link
                href={`/paper/${p.id}`}
                className="block rounded-xl bg-white px-4 py-3 ring-1 ring-zinc-200 transition-colors hover:bg-zinc-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <div className="flex items-start gap-3">
                  <p className="line-clamp-2 flex-1 text-sm leading-snug text-zinc-900">{p.title}</p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ring-1 ${
                      STATUS_STYLE[p.status] ?? STATUS_STYLE.inbox
                    }`}
                  >
                    {STATUS_LABEL[p.status] ?? p.status}
                  </span>
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-500">
                  <span>
                    {identifierLabel(p)} · {p.published.slice(0, 10)}
                  </span>
                  {p.hasCode && (
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-sans text-[10px] text-emerald-700">
                      有代码 {p.codeUrl ? `· ${p.codeUrl.replace(/^https?:\/\//, "").split("/")[0]}` : ""}
                    </span>
                  )}
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className={`rounded-full px-2 py-0.5 ring-1 ${EVIDENCE_STYLE[p.evidence.status]}`}>
                    {p.evidence.label}
                  </span>
                  <span className={p.publication.venueConflict ? "text-amber-700" : "text-zinc-500"}>
                    {p.publication.venue ?? p.venue ?? p.evidence.reason}
                  </span>
                  {p.publication.type === "journal-article" && (
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700 ring-1 ring-violet-200">
                      期刊{p.publication.year ? ` · ${p.publication.year}` : ""}
                    </span>
                  )}
                  {p.publication.type === "proceedings-article" && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700 ring-1 ring-indigo-200">
                      会议论文{p.publication.year ? ` · ${p.publication.year}` : ""}
                    </span>
                  )}
                  {p.publication.type === "proceedings-article" && p.publication.venue && (
                    <span className="text-zinc-600">
                      名称：{p.publication.venue}
                    </span>
                  )}
                  {p.publication.doi && (
                    <span className="font-mono text-zinc-500">DOI {p.publication.doi}</span>
                  )}
                  {p.journalMetrics.jcrQuartile && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-sky-700 ring-1 ring-sky-200">
                      JCR {p.journalMetrics.jcrQuartile}{p.journalMetrics.dataYear ? ` · LetPub ${p.journalMetrics.dataYear}版` : ""}
                    </span>
                  )}
                  {p.journalMetrics.scie === true && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700 ring-1 ring-indigo-200">SCIE</span>
                  )}
                  {p.journalMetrics.impactFactorLabel && (
                    <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-700 ring-1 ring-violet-200">
                      JIF {p.journalMetrics.impactFactorLabel}{p.journalMetrics.dataYear ? ` · LetPub ${p.journalMetrics.dataYear}版` : ""}
                    </span>
                  )}
                  {p.journalMetrics.journalOa && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 ring-1 ring-emerald-200">
                      期刊 OA {p.journalMetrics.journalOa === "hybrid" ? "混合" : p.journalMetrics.journalOa === "yes" ? "是" : "否"}
                    </span>
                  )}
                  {p.journalMetrics.paperIsOa !== null && (
                    <span className="rounded-full bg-teal-50 px-2 py-0.5 text-teal-700 ring-1 ring-teal-200">
                      论文 OA {p.journalMetrics.paperIsOa ? p.journalMetrics.paperOaStatus ?? "是" : "否"}
                    </span>
                  )}
                  {p.wos && (
                    <span className="rounded-full bg-cyan-50 px-2 py-0.5 text-cyan-800 ring-1 ring-cyan-200">
                      WoS · {p.wos.matchMethod === "doi" ? "DOI 精确关联" : "标题精确关联"}
                      {p.wos.categories.length > 0 ? ` · ${p.wos.categories.join("/")}` : ""}
                    </span>
                  )}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {toast && (
        <div className="fixed bottom-6 left-1/2 z-20 -translate-x-1/2 rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}
