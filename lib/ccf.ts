import ccfCatalog from "@/data/ccf-venues.json";

export type CcfRank = "A" | "B" | "C";

export interface CcfVenue {
  shortName: string;
  fullName: string;
  aliases: string[];
  field: string;
  type: "期刊" | "会议";
  rank: CcfRank;
}

export interface CcfClassification {
  edition: string;
  status: "matched" | "venue-missing" | "unmatched";
  rank: CcfRank | null;
  shortName: string | null;
  field: string | null;
  type: "期刊" | "会议" | null;
}

const venues = ccfCatalog.venues as CcfVenue[];

function normalizeVenue(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/proceedings of|the /g, "")
    .replace(/[^a-z0-9]/g, "");
}

function venueTokens(value: string): string[] {
  return value
    .toLocaleLowerCase()
    .replace(/proceedings of|the /g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function containsVenueName(reference: string[], name: string): boolean {
  const referencePhrase = ` ${reference.join(" ")} `;
  const namePhrase = venueTokens(name).join(" ");
  return Boolean(namePhrase) && referencePhrase.includes(` ${namePhrase} `);
}

const venueIndex = new Map<string, CcfVenue>();
for (const venue of venues) {
  for (const name of [venue.shortName, venue.fullName, ...venue.aliases]) {
    venueIndex.set(normalizeVenue(name), venue);
  }
}

export function classifyCcfVenue(venue: string | null | undefined): CcfClassification {
  const edition = ccfCatalog.edition;
  if (!venue?.trim()) {
    return { edition, status: "venue-missing", rank: null, shortName: null, field: null, type: null };
  }

  const resolvedShortName = resolveCcfVenueFromReference(venue);
  const match =
    venueIndex.get(normalizeVenue(venue)) ??
    (resolvedShortName ? venueIndex.get(normalizeVenue(resolvedShortName)) : undefined);
  if (!match) {
    return { edition, status: "unmatched", rank: null, shortName: null, field: null, type: null };
  }

  return {
    edition,
    status: "matched",
    rank: match.rank,
    shortName: match.shortName,
    field: match.field,
    type: match.type,
  };
}

export function resolveCcfVenueFromReference(reference: string | null | undefined): string | null {
  if (!reference?.trim()) return null;

  const referenceTokens = venueTokens(reference);
  const matches = new Map<CcfVenue, number>();
  for (const venue of venues) {
    const names = [venue.shortName, venue.fullName, ...venue.aliases];
    const matchingLength = Math.max(
      0,
      ...names
        .filter((name) => containsVenueName(referenceTokens, name))
        .map((name) => venueTokens(name).length),
    );
    if (matchingLength > 0) {
      matches.set(venue, matchingLength);
    }
  }

  const longestMatch = Math.max(0, ...matches.values());
  const bestMatches = [...matches].filter(([, length]) => length === longestMatch);
  return longestMatch > 0 && bestMatches.length === 1 ? bestMatches[0][0].shortName : null;
}

export function ccfClassificationLabel(classification: CcfClassification): string {
  if (classification.status === "venue-missing") return "来源待补全";
  if (classification.status === "unmatched") return "本领域目录未匹配";
  return `CCF ${classification.rank}`;
}
