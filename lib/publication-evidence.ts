import { publicationVenuesMatch } from "@/lib/publication";

export type SourceStatus = "pending" | "matched" | "no-venue" | "unmatched";
export type PublicationKind = "journal" | "conference" | "preprint-or-unverified";
export type EvidenceStatus =
  | "verified-journal"
  | "journal-metrics-pending"
  | "verified-conference"
  | "source-traceable"
  | "preprint-only"
  | "pending"
  | "no-venue"
  | "unmatched"
  | "conflict";

export interface CrossrefSnapshot {
  titleMatched?: boolean;
  doi?: string | null;
  venue?: string | null;
  type?: string | null;
  issn?: string[];
  publisher?: string | null;
  year?: number | null;
}

export interface OpenAlexSnapshot {
  titleMatched?: boolean;
  venue?: string | null;
  citedBy?: number | null;
  paperOaStatus?: string | null;
  paperIsOa?: boolean | null;
  journalIsOa?: boolean | null;
}

export interface LetPubSnapshot {
  matched?: boolean;
  journalName?: string | null;
  impactFactor?: number | null;
  impactFactorLabel?: string | null;
  jcrQuartile?: "Q1" | "Q2" | "Q3" | "Q4" | null;
  scie?: boolean | null;
  journalOa?: "yes" | "hybrid" | "no" | null;
  dataYear?: string | null;
  journalUrl?: string | null;
  status?: string;
}

export interface PublicationEvidence {
  status: EvidenceStatus;
  label: string;
  reason: string;
  publicationKind: PublicationKind;
  priority: "high" | "review" | "pending";
  crossrefStatus: SourceStatus;
  openalexStatus: SourceStatus;
  venueConflict: boolean;
}

export function sourceStatus(
  snapshot: { titleMatched?: boolean; venue?: string | null } | undefined,
): SourceStatus {
  if (!snapshot) return "pending";
  if (!snapshot.titleMatched) return "unmatched";
  return snapshot.venue ? "matched" : "no-venue";
}

export function derivePublicationEvidence({
  source,
  storedVenue,
  crossref,
  openalex,
  letpub,
}: {
  source: string;
  storedVenue: string | null;
  crossref?: CrossrefSnapshot;
  openalex?: OpenAlexSnapshot;
  letpub?: LetPubSnapshot;
}): PublicationEvidence {
  const crossrefVenue =
    crossref?.titleMatched && typeof crossref.venue === "string" ? crossref.venue : null;
  const openalexVenue =
    openalex?.titleMatched && typeof openalex.venue === "string" ? openalex.venue : null;
  const crossrefStatus = sourceStatus(crossref);
  const openalexStatus = sourceStatus(openalex);
  const venueConflict =
    crossrefVenue !== null &&
    openalexVenue !== null &&
    !publicationVenuesMatch(crossrefVenue, openalexVenue);
  const isJournal = crossref?.titleMatched && crossref.type === "journal-article";
  const isConference = crossref?.titleMatched && crossref.type === "proceedings-article";
  const publicationKind: PublicationKind = isJournal
    ? "journal"
    : isConference
      ? "conference"
      : "preprint-or-unverified";
  const hasJournalEvidence =
    isJournal &&
    Boolean(crossref?.doi && crossrefVenue && crossref.issn?.length) &&
    letpub?.matched === true &&
    letpub.scie === true &&
    Boolean(letpub.jcrQuartile);
  const hasConferenceEvidence =
    isConference && Boolean(crossref?.doi && crossrefVenue && crossref.year);

  if (venueConflict) {
    return {
      status: "conflict",
      label: "来源冲突",
      reason: "Crossref 与 OpenAlex 的出版来源不一致，需人工核对。",
      publicationKind,
      priority: "pending",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  if (hasJournalEvidence) {
    return {
      status: "verified-journal",
      label: `已核验期刊 · SCIE · ${letpub?.jcrQuartile}`,
      reason: "Crossref 精确匹配期刊 DOI/ISSN，LetPub ISSN 精确展示 SCIE 与 JCR 分区；阅读前仍可打开链接核对版次。",
      publicationKind,
      priority: "high",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  if (hasConferenceEvidence) {
    return {
      status: "verified-conference",
      label: "已核验会议",
      reason: "Crossref 精确匹配会议论文，且具备会议/论文集名称、出版年和 DOI；会议不适用 JCR、SCIE 或 JIF。",
      publicationKind,
      priority: "high",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  if (isJournal) {
    return {
      status: "journal-metrics-pending",
      label: "期刊指标待核验",
      reason: "已核验为期刊论文，但 SCIE、JCR 分区或 ISSN 指标链尚不完整，不进入严选期刊队列。",
      publicationKind,
      priority: "review",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  if (crossrefStatus === "pending" || openalexStatus === "pending") {
    return {
      status: "pending",
      label: "等待来源核验",
      reason: "尚未完成 Crossref 与 OpenAlex 的精确标题核验。",
      publicationKind,
      priority: "pending",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  if (crossrefStatus === "no-venue" || openalexStatus === "no-venue") {
    return {
      status: "no-venue",
      label: "未发现出版来源",
      reason: "标题命中但公开元数据未提供可用出版来源，不能据此推断期刊等级。",
      publicationKind,
      priority: "pending",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  if (source === "arxiv" && !crossref?.titleMatched) {
    return {
      status: "preprint-only",
      label: "仅预印本来源",
      reason: "当前仅能追溯到 arXiv，尚无 Crossref 精确出版记录；不能作为正式期刊/会议证明。",
      publicationKind,
      priority: "pending",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  if (storedVenue || openalexVenue) {
    return {
      status: "source-traceable",
      label: "来源可追溯",
      reason: "已有可追溯来源记录，但尚未形成期刊 SCIE/JCR 或会议 DOI 的完整核验证据。",
      publicationKind,
      priority: "review",
      crossrefStatus,
      openalexStatus,
      venueConflict,
    };
  }
  return {
    status: "unmatched",
    label: "未精确匹配",
    reason: "Crossref 与 OpenAlex 均未得到精确标题匹配，保留人工检索入口，不猜测来源或等级。",
    publicationKind,
    priority: "pending",
    crossrefStatus,
    openalexStatus,
    venueConflict,
  };
}
