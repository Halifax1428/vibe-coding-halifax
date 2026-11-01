#!/usr/bin/env node
/**
 * Seed 脚本 —— 把 seed/papers.json 灌进本地 SQLite。
 *
 * 设计要求（docs/10 S1 验收）：
 *   1. 幂等：跑两次，条数不变（按 arxiv_id 去重）
 *   2. 失败要报清楚哪一步错了，不许静默跳过
 *
 * 用法：npm run seed
 */
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = process.cwd();
const SEED_FILE = join(root, "seed", "papers.json");
const DB_PATH = process.env.PAPERDAILY_DB ?? join(root, "data", "paperdaily.db");

if (!existsSync(SEED_FILE)) {
  console.error(`[seed] 找不到种子文件：${SEED_FILE}`);
  process.exit(1);
}

// BOM 是 JSON.parse 的经典杀手：Windows 上很多工具（含 PowerShell 的 Out-File）
// 会悄悄写入 U+FEFF，报错信息却是 "Unexpected token"，极难定位。
const rawText = readFileSync(SEED_FILE, "utf8").replace(/^\uFEFF/, "");
const raw = JSON.parse(rawText);
const papers = Array.isArray(raw) ? raw : [];
if (papers.length === 0) {
  console.error("[seed] 种子文件为空，拒绝写入空库");
  process.exit(1);
}

// 与 lib/db.ts 的 papers 表保持一致（改一处必须改两处，S1 验收会检查字段）
mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`
CREATE TABLE IF NOT EXISTS papers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  arxiv_id   TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  abstract   TEXT NOT NULL,
  published  TEXT NOT NULL,
  authors    TEXT NOT NULL DEFAULT '[]',
  status     TEXT NOT NULL DEFAULT 'inbox',
  source     TEXT NOT NULL DEFAULT 'arxiv',
  venue      TEXT,
  cited_by   INTEGER,
  relevance  INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

/** 去掉 arXiv 版本后缀：2610.26729v1 → 2610.26729 */
const normalizeId = (id) => String(id).replace(/v\d+$/, "").trim();

const insert = db.prepare(`
  INSERT OR IGNORE INTO papers
    (arxiv_id, title, abstract, published, authors, status, source, venue, cited_by, relevance)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

let inserted = 0;
for (const p of papers) {
  const id = normalizeId(p.arxivId ?? p.arxiv_id ?? "");
  if (!id) {
    console.warn("[seed] 跳过一条缺少 arxivId 的记录：", p.title?.slice(0, 40));
    continue;
  }
  const r = insert.run(
    id,
    String(p.title ?? "").trim(),
    String(p.abstract ?? "").trim(),
    String(p.published ?? ""),
    JSON.stringify(p.authors ?? []),
    String(p.status ?? "inbox"),
    String(p.source ?? "arxiv"),
    p.venue ?? null,
    p.citedBy ?? p.cited_by ?? null,
    p.relevance ?? null,
  );
  inserted += r.changes;
}

const total = db.prepare("SELECT COUNT(*) AS n FROM papers").get().n;
console.log(`[seed] 种子文件 ${papers.length} 条，本次新增 ${inserted} 条，库内合计 ${total} 条`);
console.log(`[seed] 数据库：${DB_PATH}`);
db.close();
