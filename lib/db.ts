import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * 全项目唯一的数据库入口。
 * 用 Node 24 内置的 node:sqlite —— 零依赖、无本地编译，保证评委机器上 npm ci 不会失败。
 * 见 docs/11-可复现架构.md 第 3 节。
 */
export const DB_PATH =
  process.env.PAPERDAILY_DB ?? join(process.cwd(), "data", "paperdaily.db");

const SCHEMA = `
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
CREATE INDEX IF NOT EXISTS idx_papers_status ON papers(status);
CREATE INDEX IF NOT EXISTS idx_papers_published ON papers(published DESC);

CREATE TABLE IF NOT EXISTS llm_calls (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt_hash TEXT NOT NULL UNIQUE,
  model       TEXT NOT NULL,
  request     TEXT NOT NULL,
  response    TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  replayable  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS fetch_snapshots (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  source     TEXT NOT NULL,
  query_hash TEXT NOT NULL,
  response   TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS decisions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  round      INTEGER NOT NULL,
  chosen     TEXT NOT NULL,
  eliminated TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS status_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  paper_id   INTEGER NOT NULL,
  from_status TEXT,
  to_status  TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_status_log_paper ON status_log(paper_id);

CREATE TABLE IF NOT EXISTS profile (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  tags       TEXT NOT NULL,
  origin     TEXT NOT NULL DEFAULT 'derived',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 检索方向与偏好：可改，不写死在代码里
CREATE TABLE IF NOT EXISTS settings (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  topic       TEXT NOT NULL,
  query       TEXT NOT NULL,
  openalex_query TEXT NOT NULL DEFAULT '',
  prefer_code INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 只保存用户主动导入的 WoS RIS 的最小核验字段；不保存原始导出文件。
CREATE TABLE IF NOT EXISTS wos_imports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name     TEXT NOT NULL,
  file_sha256   TEXT NOT NULL UNIQUE,
  record_count  INTEGER NOT NULL,
  matched_doi   INTEGER NOT NULL DEFAULT 0,
  matched_title INTEGER NOT NULL DEFAULT 0,
  unmatched     INTEGER NOT NULL DEFAULT 0,
  conflicts     INTEGER NOT NULL DEFAULT 0,
  imported_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS wos_records (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  import_id        INTEGER NOT NULL,
  paper_id         INTEGER,
  title            TEXT NOT NULL,
  normalized_title TEXT NOT NULL,
  doi              TEXT,
  accession_number TEXT,
  collection       TEXT,
  categories_json  TEXT NOT NULL DEFAULT '[]',
  source_name      TEXT,
  publication_year INTEGER,
  cited_by         INTEGER,
  document_type    TEXT,
  match_method     TEXT NOT NULL,
  metadata_json    TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(import_id) REFERENCES wos_imports(id),
  FOREIGN KEY(paper_id) REFERENCES papers(id)
);
CREATE INDEX IF NOT EXISTS idx_wos_records_paper ON wos_records(paper_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_wos_records_doi ON wos_records(doi);
CREATE INDEX IF NOT EXISTS idx_wos_records_accession ON wos_records(accession_number);
`;

/** 默认检索方向（首次启动写入 settings，之后由用户改） */
export const DEFAULT_TOPIC = "建筑立面图像分割";
export const DEFAULT_ARXIV_QUERY = "all:facade+AND+cat:cs.CV";
export const DEFAULT_OPENALEX_QUERY = "building facade segmentation";

/**
 * 轻量迁移：给已存在的旧库补列。
 * 为什么需要：CREATE TABLE IF NOT EXISTS 不会给旧表加字段，
 * 评委或我们自己用旧 db 文件时会缺列，报 "no column named ..."。
 */
function migrate(db: DatabaseSync) {
  const hasColumn = (table: string, col: string) => {
    const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as { name: string }[];
    return rows.some((r) => r.name === col);
  };

  if (!hasColumn("papers", "comment")) db.exec("ALTER TABLE papers ADD COLUMN comment TEXT");
  if (!hasColumn("papers", "code_url")) db.exec("ALTER TABLE papers ADD COLUMN code_url TEXT");
  if (!hasColumn("papers", "has_code")) {
    db.exec("ALTER TABLE papers ADD COLUMN has_code INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasColumn("settings", "openalex_query")) {
    db.exec("ALTER TABLE settings ADD COLUMN openalex_query TEXT NOT NULL DEFAULT ''");
  }
  if (!hasColumn("wos_records", "categories_json")) {
    db.exec("ALTER TABLE wos_records ADD COLUMN categories_json TEXT NOT NULL DEFAULT '[]'");
    if (hasColumn("wos_records", "indexes_json")) {
      db.exec(
        "UPDATE wos_records SET categories_json = indexes_json WHERE categories_json = '[]' AND indexes_json IS NOT NULL",
      );
    }
  }

  const exists = db.prepare("SELECT COUNT(*) AS n FROM settings").get() as { n: number };
  if (exists.n === 0) {
    db.prepare("INSERT INTO settings (id, topic, query, openalex_query, prefer_code) VALUES (1, ?, ?, ?, 1)").run(
      DEFAULT_TOPIC,
      DEFAULT_ARXIV_QUERY,
      DEFAULT_OPENALEX_QUERY,
    );
  } else {
    db.prepare(
      "UPDATE settings SET openalex_query = ? WHERE id = 1 AND trim(openalex_query) = ''",
    ).run(DEFAULT_OPENALEX_QUERY);
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __paperdailyDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (!globalThis.__paperdailyDb) {
    mkdirSync(dirname(DB_PATH), { recursive: true });
    const db = new DatabaseSync(DB_PATH);
    db.exec("PRAGMA journal_mode = WAL;");
    globalThis.__paperdailyDb = db;
  }
  // 每次取连接都跑一遍建表语句：
  // 1) 幂等（IF NOT EXISTS）；2) 解决"旧库文件缺少新表"的问题——
  //    开发中加表后不重启进程也能生效，评委用旧 db 也不会 500。
  globalThis.__paperdailyDb.exec(SCHEMA);
  migrate(globalThis.__paperdailyDb);
  return globalThis.__paperdailyDb;
}

export interface Settings {
  topic: string;
  arxivQuery: string;
  openAlexQuery: string;
  preferCode: boolean;
}

/** 读检索设置；表里没有就返回默认值（并把默认值写入） */
export function getSettings(): Settings {
  const db = getDb();
  const row = db.prepare("SELECT topic, query, openalex_query, prefer_code FROM settings WHERE id = 1").get() as
    | { topic: string; query: string; openalex_query: string; prefer_code: number }
    | undefined;
  if (!row) {
    db.prepare("INSERT OR REPLACE INTO settings (id, topic, query, openalex_query, prefer_code) VALUES (1, ?, ?, ?, 1)").run(
      DEFAULT_TOPIC,
      DEFAULT_ARXIV_QUERY,
      DEFAULT_OPENALEX_QUERY,
    );
    return {
      topic: DEFAULT_TOPIC,
      arxivQuery: DEFAULT_ARXIV_QUERY,
      openAlexQuery: DEFAULT_OPENALEX_QUERY,
      preferCode: true,
    };
  }
  return {
    topic: row.topic,
    arxivQuery: row.query,
    openAlexQuery: row.openalex_query || DEFAULT_OPENALEX_QUERY,
    preferCode: row.prefer_code === 1,
  };
}

/** 演示模式：默认 REPLAY（离线）。只有显式 DEMO_MODE=0 才是 LIVE。
 * 这样评委 clone 下来、不配 .env 时，页面显示的是"离线回放"，不会假装实时。 */
export function isReplayMode(): boolean {
  return process.env.DEMO_MODE !== "0";
}
