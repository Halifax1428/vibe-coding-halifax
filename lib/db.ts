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
`;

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
  return globalThis.__paperdailyDb;
}

/** 演示模式：默认 REPLAY（离线）。只有显式 DEMO_MODE=0 才是 LIVE。
 * 这样评委 clone 下来、不配 .env 时，页面显示的是"离线回放"，不会假装实时。 */
export function isReplayMode(): boolean {
  return process.env.DEMO_MODE !== "0";
}
