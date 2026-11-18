#!/usr/bin/env node
/**
 * 演示/录制前的状态准备。
 *
 * 为什么需要：长期开发后库里会有几十篇论文、若干轮折半记录，
 * 直接演示时"20 → 10 → 5 → 3"的节奏会被打乱，评委看到的是半截状态。
 *
 * 这个脚本把数据整理成"可以一次演完"的起点：
 *   - 20 篇待读（优先保留有公开代码库的，便于展示代码徽标）
 *   - 其余标记为候选（不进折半池，也不显示成"已弃"）
 *   - 清空折半决策、状态变更日志、画像（画像会从决策重新推导）
 *   - 保留 llm_calls 与 fetch_snapshots（离线回放需要）
 *
 * 用法：node tools/demo-prepare.mjs
 */
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

const DB_PATH = process.env.PAPERDAILY_DB ?? join(process.cwd(), "data", "paperdaily.db");
const INBOX_TARGET = 20;

const db = new DatabaseSync(DB_PATH);

const count = (sql, ...args) => db.prepare(sql).get(...args).n;

// 1) 清空过程状态
db.exec("DELETE FROM decisions");
db.exec("DELETE FROM status_log");
db.exec("DELETE FROM profile");

// 2) 选 20 篇进折半池：有代码的优先，其次按发布时间新到旧
const picked = db
  .prepare(
    `SELECT id FROM papers
     ORDER BY has_code DESC, published DESC
     LIMIT ?`,
  )
  .all(INBOX_TARGET)
  .map((r) => r.id);

// 3) 其余置为候选
db.exec("UPDATE papers SET status = 'shortlisted'");
const stmt = db.prepare("UPDATE papers SET status = 'inbox' WHERE id = ?");
for (const id of picked) stmt.run(id);

// 4) 入库时间对齐到今天：否则首页"今日新增"是 0，演示时第一屏数字不好看
db.prepare("UPDATE papers SET created_at = datetime('now') WHERE status = 'inbox'").run();

const total = count("SELECT COUNT(*) AS n FROM papers");
const inbox = count("SELECT COUNT(*) AS n FROM papers WHERE status = 'inbox'");
const withCode = count("SELECT COUNT(*) AS n FROM papers WHERE has_code = 1");
const inboxWithCode = count("SELECT COUNT(*) AS n FROM papers WHERE status = 'inbox' AND has_code = 1");

console.log("[demo] 演示状态已就绪");
console.log(`  论文总数      ${total}`);
console.log(`  待读（折半池） ${inbox}`);
console.log(`  有公开代码库  ${withCode}（其中入池 ${inboxWithCode}）`);
console.log(`  折半决策/画像 已重置 → 从第 1 轮开始`);
console.log(`  模型缓存/快照 保留（离线回放可用）`);

// 预期节奏提示
let n = inbox;
const steps = [];
while (n > 3) {
  n = Math.ceil(n / 2);
  steps.push(n);
}
console.log(`  预期节奏      ${inbox} → ${steps.join(" → ")}（共 ${steps.length} 轮收敛）`);

db.close();
