import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { lookupByTitle } from "@/lib/openalex";
import { lookupCrossrefByTitle } from "@/lib/crossref";
import { publicationVenuesMatch } from "@/lib/publication";
import { lookupLetPubByIssn } from "@/lib/letpub";

interface Row {
  id: number;
  title: string;
}

interface SnapshotRow {
  source: "crossref" | "openalex" | "letpub";
  query_hash: string;
  response: string;
}

function parseSnapshot<T>(snapshot: SnapshotRow | undefined): T | null {
  if (!snapshot) return null;
  try {
    return JSON.parse(snapshot.response) as T;
  } catch {
    return null;
  }
}

function needsEnrichment(row: Row, snapshots: Map<string, SnapshotRow>): boolean {
  const hash = createHash("sha256").update(row.title).digest("hex");
  const crossref = parseSnapshot<{
    titleMatched?: boolean;
    type?: string | null;
  }>(snapshots.get(`crossref:${hash}`));
  const needsJournalLookup =
    crossref?.titleMatched === true &&
    crossref.type === "journal-article" &&
    !snapshots.has(`letpub:${hash}`);
  return (
    !snapshots.has(`crossref:${hash}`) ||
    !snapshots.has(`openalex:${hash}`) ||
    needsJournalLookup
  );
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      mode?: unknown;
      limit?: unknown;
      paperIds?: unknown;
    };
    const mode = body.mode === "live" ? "live" : "replay";
    const limit = Math.max(1, Math.min(20, Number(body.limit) || 8));
    const requestedIds = Array.isArray(body.paperIds)
      ? body.paperIds.filter((value): value is number => Number.isInteger(value) && value > 0)
      : [];

    if (mode === "replay") {
      return NextResponse.json({
        mode,
        checked: 0,
        updated: 0,
        processed: 0,
        unmatched: 0,
        noVenue: 0,
        conflicts: 0,
        failed: 0,
        failedSources: 0,
        remaining: 0,
        hasMore: false,
        note: "离线模式不发外部请求，来源核验已跳过（已有 venue 的数据仍会显示）",
      });
    }

    const db = getDb();
    const snapshots = (db
      .prepare(
        "SELECT source, query_hash, response FROM fetch_snapshots WHERE source IN ('crossref', 'openalex', 'letpub') ORDER BY id DESC",
      )
      .all() as unknown as SnapshotRow[]);
    const snapshotBySourceAndHash = new Map<string, SnapshotRow>();
    for (const snapshot of snapshots) {
      const key = `${snapshot.source}:${snapshot.query_hash}`;
      if (!snapshotBySourceAndHash.has(key)) snapshotBySourceAndHash.set(key, snapshot);
    }
    const allRows = db
      .prepare("SELECT id, title FROM papers ORDER BY id")
      .all() as unknown as Row[];
    const requestedIdSet = new Set(requestedIds);
    const queue = allRows.filter(
      (row) =>
        (requestedIdSet.size === 0 || requestedIdSet.has(row.id)) &&
        needsEnrichment(row, snapshotBySourceAndHash),
    );
    const rows = queue
      .slice(0, limit);

    let updated = 0;
    let processed = 0;
    let unmatched = 0;
    let noVenue = 0;
    let conflicts = 0;
    let failed = 0;
    let failedSources = 0;

    for (const row of rows) {
      const queryHash = createHash("sha256").update(row.title).digest("hex");
      const crossrefKey = `crossref:${queryHash}`;
      const openalexKey = `openalex:${queryHash}`;
      const letpubKey = `letpub:${queryHash}`;
      const existingCrossref = snapshotBySourceAndHash.get(crossrefKey);
      const existingOpenAlex = snapshotBySourceAndHash.get(openalexKey);
      const existingLetPub = snapshotBySourceAndHash.get(letpubKey);

      let rowFailed = false;
      const results = await Promise.allSettled([
        existingCrossref ? Promise.resolve(null) : lookupCrossrefByTitle(row.title),
        existingOpenAlex ? Promise.resolve(null) : lookupByTitle(row.title),
      ]);
      const [crossrefResult, openAlexResult] = results;
      const crossref =
        crossrefResult.status === "fulfilled" ? crossrefResult.value : null;
      const openalex =
        openAlexResult.status === "fulfilled" ? openAlexResult.value : null;
      if (crossrefResult.status === "rejected" || openAlexResult.status === "rejected") {
        rowFailed = true;
        failedSources += Number(crossrefResult.status === "rejected");
        failedSources += Number(openAlexResult.status === "rejected");
      }

      try {
        if (crossref) {
          const snapshot = {
            source: "crossref" as const,
            query_hash: queryHash,
            response: JSON.stringify(crossref),
          };
          db.prepare(
            "INSERT INTO fetch_snapshots (source, query_hash, response) VALUES (?, ?, ?)",
          ).run(snapshot.source, snapshot.query_hash, snapshot.response);
          snapshotBySourceAndHash.set(crossrefKey, snapshot);
        }
        if (openalex) {
          const snapshot = {
            source: "openalex" as const,
            query_hash: queryHash,
            response: JSON.stringify(openalex),
          };
          db.prepare(
            "INSERT INTO fetch_snapshots (source, query_hash, response) VALUES (?, ?, ?)",
          ).run(snapshot.source, snapshot.query_hash, snapshot.response);
          snapshotBySourceAndHash.set(openalexKey, snapshot);
        }

        const crossrefInfo = parseSnapshot<{
          titleMatched?: boolean;
          venue?: string | null;
          type?: string | null;
          issn?: string[];
        }>(snapshotBySourceAndHash.get(crossrefKey));
        if (!existingLetPub && crossrefInfo?.titleMatched && crossrefInfo.type === "journal-article") {
          const issn = crossrefInfo.issn?.[0];
          if (issn) {
            try {
              const found = await lookupLetPubByIssn(issn);
              const snapshot = {
                source: "letpub" as const,
                query_hash: queryHash,
                response: JSON.stringify(found),
              };
              db.prepare(
                "INSERT INTO fetch_snapshots (source, query_hash, response) VALUES (?, ?, ?)",
              ).run(snapshot.source, snapshot.query_hash, snapshot.response);
              snapshotBySourceAndHash.set(letpubKey, snapshot);
            } catch {
              rowFailed = true;
              failedSources += 1;
            }
          } else {
            const snapshot = {
              source: "letpub" as const,
              query_hash: queryHash,
              response: JSON.stringify({ status: "missing-issn" }),
            };
            db.prepare(
              "INSERT INTO fetch_snapshots (source, query_hash, response) VALUES (?, ?, ?)",
            ).run(snapshot.source, snapshot.query_hash, snapshot.response);
            snapshotBySourceAndHash.set(letpubKey, snapshot);
          }
        }
        const openAlexInfo = parseSnapshot<{
          titleMatched?: boolean;
          venue?: string | null;
          citedBy?: number | null;
        }>(snapshotBySourceAndHash.get(openalexKey));
        const crossrefVenue =
          crossrefInfo?.titleMatched && typeof crossrefInfo.venue === "string"
            ? crossrefInfo.venue
            : null;
        const openAlexVenue =
          openAlexInfo?.titleMatched && typeof openAlexInfo.venue === "string"
            ? openAlexInfo.venue
            : null;
        const venueConflict =
          crossrefVenue !== null &&
          openAlexVenue !== null &&
          !publicationVenuesMatch(crossrefVenue, openAlexVenue);

        if (venueConflict) {
          conflicts += 1;
        } else if (crossrefVenue || openAlexVenue || typeof openAlexInfo?.citedBy === "number") {
          const result = db
            .prepare(
              "UPDATE papers SET venue = COALESCE(venue, ?), cited_by = COALESCE(cited_by, ?) WHERE id = ?",
            )
            .run(
              venueConflict ? null : crossrefVenue ?? openAlexVenue,
              openAlexInfo?.citedBy ?? null,
              row.id,
            );
          if (result.changes > 0) updated += 1;
        }

        if (crossrefInfo?.titleMatched || openAlexInfo?.titleMatched) {
          if (!crossrefVenue && !openAlexVenue) noVenue += 1;
        } else {
          unmatched += 1;
        }
        if (!rowFailed) processed += 1;
      } catch {
        if (!rowFailed) failed += 1;
      }
      if (rowFailed) failed += 1;
    }

    return NextResponse.json({
      mode,
      checked: rows.length,
      processed,
      updated,
      unmatched,
      noVenue,
      conflicts,
      failed,
      failedSources,
      remaining: allRows.filter((row) => {
        if (requestedIdSet.size > 0 && !requestedIdSet.has(row.id)) return false;
        return needsEnrichment(row, snapshotBySourceAndHash);
      }).length,
      hasMore: allRows.some((row) => {
        if (requestedIdSet.size > 0 && !requestedIdSet.has(row.id)) return false;
        return needsEnrichment(row, snapshotBySourceAndHash);
      }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
