import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { normalizePaperTitle } from "@/lib/openalex";
import { normalizeDoi, parseWosRis, type WosMatchMethod } from "@/lib/wos";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface PaperRow {
  id: number;
  title: string;
}

interface CrossrefSnapshot {
  doi?: string | null;
  titleMatched?: boolean;
}

function titleHash(title: string): string {
  return createHash("sha256").update(title).digest("hex");
}

function json(response: unknown): CrossrefSnapshot | null {
  try {
    return JSON.parse(String(response)) as CrossrefSnapshot;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "请选择 WoS 导出的 .ris 文件。" }, { status: 400 });
    }
    if (!/\.ris$/i.test(file.name)) {
      return NextResponse.json({ error: "当前仅支持 WoS 导出的 RIS（.ris）文件。" }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "RIS 文件必须大于 0 且不超过 5 MB。" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = parseWosRis(buffer.toString("utf8"));
    if (parsed.records.length === 0) {
      return NextResponse.json(
        { error: "未读取到含标题的 RIS 记录。请在 WoS Core Collection 导出 RIS 格式并保留完整记录。" },
        { status: 400 },
      );
    }

    const db = getDb();
    const fileSha256 = createHash("sha256").update(buffer).digest("hex");
    const duplicate = db
      .prepare("SELECT id FROM wos_imports WHERE file_sha256 = ?")
      .get(fileSha256) as { id: number } | undefined;
    if (duplicate) {
      return NextResponse.json(
        { error: `该 RIS 文件已导入（导入编号 ${duplicate.id}）。原文件未重复保存。` },
        { status: 409 },
      );
    }

    const papers = db.prepare("SELECT id, title FROM papers").all() as unknown as PaperRow[];
    const byTitle = new Map<string, PaperRow[]>();
    for (const paper of papers) {
      const key = normalizePaperTitle(paper.title);
      if (!key) continue;
      byTitle.set(key, [...(byTitle.get(key) ?? []), paper]);
    }
    const doiByPaperId = new Map<number, string>();
    const snapshots = db.prepare(
      "SELECT query_hash, response FROM fetch_snapshots WHERE source = 'crossref' ORDER BY id DESC",
    ).all() as unknown as { query_hash: string; response: string }[];
    for (const paper of papers) {
      const snapshot = snapshots.find((item) => item.query_hash === titleHash(paper.title));
      const crossref = snapshot ? json(snapshot.response) : null;
      const doi = crossref?.titleMatched ? normalizeDoi(crossref.doi) : null;
      if (doi) doiByPaperId.set(paper.id, doi);
    }
    const byDoi = new Map<string, PaperRow[]>();
    for (const [paperId, doi] of doiByPaperId) {
      const paper = papers.find((item) => item.id === paperId);
      if (paper) byDoi.set(doi, [...(byDoi.get(doi) ?? []), paper]);
    }

    let matchedDoi = 0;
    let matchedTitle = 0;
    let unmatched = 0;
    let conflicts = 0;
    const staged = parsed.records.map((record) => {
      const doiCandidates = record.doi ? byDoi.get(record.doi) ?? [] : [];
      const titleCandidates = byTitle.get(record.normalizedTitle) ?? [];
      let paperId: number | null = null;
      let matchMethod: WosMatchMethod = "unmatched";
      if (doiCandidates.length === 1) {
        paperId = doiCandidates[0].id;
        matchMethod = "doi";
        matchedDoi += 1;
      } else if (doiCandidates.length > 1) {
        matchMethod = "conflict";
        conflicts += 1;
      } else if (titleCandidates.length === 1) {
        paperId = titleCandidates[0].id;
        matchMethod = "title";
        matchedTitle += 1;
      } else if (titleCandidates.length > 1) {
        matchMethod = "conflict";
        conflicts += 1;
      } else {
        unmatched += 1;
      }
      return { record, paperId, matchMethod };
    });

    const insertImport = db.prepare(
      `INSERT INTO wos_imports
       (file_name, file_sha256, record_count, matched_doi, matched_title, unmatched, conflicts)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertRecord = db.prepare(
      `INSERT INTO wos_records
       (import_id, paper_id, title, normalized_title, doi, accession_number, collection, categories_json,
        source_name, publication_year, cited_by, document_type, match_method, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    db.exec("BEGIN IMMEDIATE");
    let importId: number;
    try {
      const result = insertImport.run(
        file.name.slice(0, 180),
        fileSha256,
        parsed.records.length,
        matchedDoi,
        matchedTitle,
        unmatched,
        conflicts,
      );
      importId = Number(result.lastInsertRowid);
      for (const item of staged) {
        insertRecord.run(
          importId,
          item.paperId,
          item.record.title,
          item.record.normalizedTitle,
          item.record.doi,
          item.record.accessionNumber,
          item.record.collection,
          JSON.stringify(item.record.categories),
          item.record.sourceName,
          item.record.publicationYear,
          item.record.citedBy,
          item.record.documentType,
          item.matchMethod,
          JSON.stringify(item.record),
        );
      }
      db.exec("COMMIT");
    } catch (transactionError) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw transactionError;
    }

    return NextResponse.json({
      ok: true,
      importId,
      imported: parsed.records.length,
      skipped: parsed.skipped,
      matchedDoi,
      matchedTitle,
      unmatched,
      conflicts,
      note: "原始 RIS 文件未写入数据库；仅保存最小核验字段、文件 SHA-256 与匹配审计信息。",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
