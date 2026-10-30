#!/usr/bin/env node
/**
 * plog.mjs —— 记录一条 Prompt 到 prompts/log.md
 *
 * 用法：
 *   node tools/plog.mjs --goal "实现任务创建接口" --ctx "只改 app/api/tasks/route.ts" \
 *        --result "新增 POST 处理器" --note "接受，补了必填校验"
 *
 * 选项：
 *   --goal    目标（必填）
 *   --ctx     上下文/约束
 *   --result  AI 实际产出
 *   --note    你的决策与验证
 *   --status  hit | rework（默认 hit），用于统计命中率
 *
 * 输出：P-编号。把它写进 commit message：feat: xxx [P-007]
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOG = join(ROOT, 'prompts', 'log.md');

const argv = process.argv.slice(2);
const opt = {};
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const key = a.slice(2);
    const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '';
    opt[key] = val;
  }
}

if (!opt.goal) {
  console.error('缺少 --goal。示例：');
  console.error('  node tools/plog.mjs --goal "实现任务创建接口" --ctx "只改 route.ts" --result "新增 POST" --note "补了校验"');
  process.exit(1);
}

function git(args) {
  try {
    return execSync(`git ${args}`, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

const head = git('rev-parse --short HEAD') || 'no-commit';
const branch = git('rev-parse --abbrev-ref HEAD') || '-';
const dirty = git('status --porcelain') ? ' *未提交*' : '';

if (!existsSync(LOG)) {
  writeFileSync(LOG, '# Prompt 记录\n\n> 由 tools/plog.mjs 自动追加。每条对应一次 commit。\n\n', 'utf8');
}

const text = readFileSync(LOG, 'utf8');
const nums = [...text.matchAll(/^## P-(\d+)/gm)].map((m) => Number(m[1]));
const id = `P-${String(nums.length ? Math.max(...nums) + 1 : 1).padStart(3, '0')}`;

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

const status = (opt.status || 'hit').toLowerCase() === 'rework' ? '返工' : '命中';

const block = [
  '',
  `## ${id} · ${stamp} · \`${head}\` · 分支 \`${branch}\`${dirty}`,
  '',
  `- **目标**：${opt.goal}`,
  `- **上下文**：${opt.ctx || '（未记录）'}`,
  `- **产出**：${opt.result || '（待补）'}`,
  `- **决策/验证**：${opt.note || '（待补）'}`,
  `- **结果**：${status}`,
  '',
].join('\n');

appendFileSync(LOG, block, 'utf8');

console.log(`已记录 ${id}`);
console.log(`建议提交信息： <type>: ${opt.goal} [${id}]`);
