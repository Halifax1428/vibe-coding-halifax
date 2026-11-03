import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { lookupByTitle } from "@/lib/openalex";

interface Row {
  id: number;
  title: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { mode?: unknown; limit?: unknown };
    const mode = body.mode === "live" ? "live" : "replay";
    const limit = Math.max(1, Math.min(20, Number(body.limit) || 8));

    if (mode === "replay") {
      return NextResponse.json({
        mode,
        checked: 0,
        updated: 0,
        note: "离线模式不发外部请求，补全已跳过（已有 venue 的数据仍会显示）",
      });
    }

    const db = getDb();
    const rows = db
      .prepare("SELECT id, title FROM papers WHERE venue IS NULL ORDER BY id LIMIT ?")
      .all(limit) as unknown as Row[];

    let updated = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        const info = await lookupByTitle(row.title);
        if (info.venue || typeof info.citedBy === "number") {
          db.prepare("UPDATE papers SET venue = ?, cited_by = ? WHERE id = ?").run(
            info.venue,
            info.citedBy,
            row.id,
          );
          updated += 1;
        }
        db.prepare(
          "INSERT INTO fetch_snapshots (source, query_hash, response) VALUES ('openalex', ?, ?)",
        ).run(
          createHash("sha256").update(row.title).digest("hex"),
          JSON.stringify(info),
        );
      } catch {
        failed += 1;
      }
    }

    return NextResponse.json({ mode, checked: rows.length, updated, failed });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
