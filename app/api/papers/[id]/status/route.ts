import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

const VALID = new Set(["inbox", "shortlisted", "kept", "dropped"]);

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const paperId = Number(id);
    if (!Number.isInteger(paperId) || paperId <= 0) {
      return NextResponse.json({ error: "非法 id" }, { status: 400 });
    }

    const body = (await request.json()) as { status?: string };
    const status = String(body.status ?? "");
    if (!VALID.has(status)) {
      return NextResponse.json(
        { error: `status 必须是 ${[...VALID].join(" / ")} 之一` },
        { status: 400 },
      );
    }

    const db = getDb();
    const row = db.prepare("SELECT status FROM papers WHERE id = ?").get(paperId) as
      | { status: string }
      | undefined;
    if (!row) {
      return NextResponse.json({ error: "论文不存在" }, { status: 404 });
    }

    db.prepare("UPDATE papers SET status = ? WHERE id = ?").run(status, paperId);
    db.prepare("INSERT INTO status_log (paper_id, from_status, to_status) VALUES (?, ?, ?)").run(
      paperId,
      row.status,
      status,
    );

    return NextResponse.json({ id: paperId, from: row.status, status });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
