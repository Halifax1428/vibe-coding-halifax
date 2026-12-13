import { classifyCcfVenue, resolveCcfVenueFromReference } from "@/lib/ccf";
import { normalizePaperTitle } from "@/lib/openalex";

export function publicationVenuesMatch(first: string, second: string): boolean {
  const firstCcf = classifyCcfVenue(first);
  const secondCcf = classifyCcfVenue(second);
  const firstShortName = firstCcf.shortName ?? resolveCcfVenueFromReference(first);
  const secondShortName = secondCcf.shortName ?? resolveCcfVenueFromReference(second);
  if (firstShortName && secondShortName) {
    return firstShortName === secondShortName;
  }
  return normalizePaperTitle(first) === normalizePaperTitle(second);
}
