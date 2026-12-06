# 交接给 Codex · 项目简报

> 这是给一个**全新编码代理**的第一份、也是必读的一份文档。
> 读完本文件就能理解项目全貌；需要细节时，按文末「文档索引」跳到对应文件。

---

## 1. 项目是什么

**海洲（PaperDaily）**：面向细分研究方向的论文筛选工具。

- 痛点：细分方向（如建筑立面图像分割）一年只有几十篇新论文，真正的痛是「积压了几十篇没读，不知道今天从哪篇开始」，不是「信息过载」。
- 解法：**折半筛选**。候选池每轮砍半，每半给 3 篇代表作 + 共同特征，用户选「更像哪一半」，20 → 10 → 5 → 3，三次点击收敛。
- 另有一条 80/20：折半纯利用，另有 2 篇「探索推荐」故意给与画像最不像的论文（防信息茧房）。

## 2. 当前状态快照

| 项 | 值 |
|---|---|
| 代码规模 | 36 个文件 / 3839 行（app 19 / lib 9 / components 4 / scripts+tools） |
| Git 提交 | 57 次，一模块一次，提交信息带 `[P-编号]` |
| 页面 | 6 个：看板 `/`、列表 `/papers`、详情 `/paper/[id]`、折半 `/halving`、知识库 `/knowledge`、画像 `/profile` |
| 接口 | 12 组（见 `docs/16-复现手册.md` 附录 A） |
| 数据 | `seed/papers.json` 20 篇真实 arXiv 快照（随仓库提交）；本地库 `data/paperdaily.db`（gitignore） |
| 交付物 | 视频 5:20、技术文档 PDF 16 页（在 `dist/`） |
| 状态 | **功能已冻结，不再加功能**；后续只修 bug、补材料 |

## 3. 技术栈与硬约束（不可改）

| 层 | 选择 | 硬约束 |
|---|---|---|
| 框架 | Next.js **16.4.3**（App Router + Turbopack） | 不降级、不换框架 |
| 语言 | TypeScript 严格模式 | `tsc --noEmit` 必须退出码 0 |
| 样式 | Tailwind v4（经 `@tailwindcss/turbopack`） | 不引任何 UI 组件库 |
| 存储 | **`node:sqlite`**（Node 24 内置） | **禁止换成 Prisma / better-sqlite3 / drizzle**——零原生依赖是「10 分钟复现」的前提 |
| 运行时 | Node ≥ 24.15 | `node:sqlite` 依赖它 |
| 模型 | OpenAI 兼容接口 | 配置只在 `.env`；**全项目只有 `lib/llm.ts` 出现 `chat/completions`** |

## 4. 架构地图

### 分层（依赖单向：页面 → 接口 → 领域 → 存储）

```
app/*          页面与 Route Handler（12 组 API）
lib/           领域逻辑：db / llm / halving / text / chat / arxiv / openalex / types / useMode
scripts/       种子脚本 seed.mjs
components/     AppShell / ChatPanel / ModeSwitch / ScorePanel
data/          node:sqlite 数据库文件（gitignore，由 seed 生成）
seed/          论文快照（随仓库提交）
```

### 数据表（7 张，见 `lib/db.ts`）

| 表 | 作用 |
|---|---|
| `papers` | 论文主表：arxiv_id 唯一、status、venue、cited_by、relevance、has_code、code_url |
| `llm_calls` | 模型调用缓存，按 prompt_hash 回放（可复现的根基） |
| `fetch_snapshots` | arXiv/OpenAlex 原始返回快照（离线重放） |
| `decisions` | 折半决策：round / chosen / eliminated |
| `status_log` | 状态流转留痕 |
| `profile` | 偏好画像（tags + origin） |
| `settings` | 检索方向：topic / query / prefer_code（界面可改） |

### 唯一入口原则

- 模型调用只在 `lib/llm.ts`（含回放、降级、规则打分三路径）
- 数据库连接只在 `lib/db.ts`（每次取连接幂等建表 + 轻量迁移补列）

### 双模式

| 模式 | 外部请求 | 数据来源 |
|---|---|---|
| LIVE（`DEMO_MODE=0`） | 全实调 | 实时 |
| REPLAY（默认） | **零请求** | 本地快照 + 调用缓存 + 规则分 |

**没有 API Key 时不许报错**，必须降级为规则打分并在界面标注。评审机器上没有作者的 Key，这是硬前提。

## 5. 关键文件速查

| 文件 | 干什么 |
|---|---|
| `lib/db.ts` | 单例 + 建表 + `migrate()` + `getSettings()` |
| `lib/llm.ts` | 唯一模型入口：`scorePaper` / `callChat` / 缓存 / 降级 |
| `lib/halving.ts` | 确定性二分（按 id 奇偶交错，**不用随机数**）、特征、收敛 |
| `lib/text.ts` | 领域词表、画像推导、匹配度、探索挑选 |
| `lib/chat.ts` | 右侧 AI 面板的控制协议（路径白名单 + 规则降级） |
| `lib/arxiv.ts` | 抓取 + Atom 解析 + 代码库链接识别 |
| `lib/openalex.ts` | 补 venue 与引用（**必须 `filter=title.search:`**） |
| `scripts/seed.mjs` | 幂等灌库（`INSERT ... ON CONFLICT DO UPDATE`） |
| `tools/demo-prepare.mjs` | 演示前把数据整理成 20 篇待读 + 清决策 |

## 6. Next 16 三条会咬人的规则（写代码前必看）

1. **同步数据库驱动的 GET 必须 `await connection()`**，否则 `next build` 会把 `/api/papers` 等标成 `○ Static`，生产环境数据永久冻结，且 dev 下完全正常、不报错。
2. **要正确 404 的页面加 `export const instant = false`**，且不要在 `<Suspense>` 内调 `notFound()`（状态码会变 200）。
3. **绝不能写 `export const dynamic = "force-dynamic"`**——与 `cacheComponents: true` 互斥，整页 500。

> 版本高于训练记忆：Next 16 把 `middleware` 改名 `proxy`、`params`/`searchParams` 是 Promise。写代码前先查 `node_modules/next/dist/docs/`，或读 `docs/08-Next16速查.md`。

## 7. 约定（不要破坏）

- **提交信息**：`<type>: <描述> [P-编号]`，type ∈ feat/fix/refactor/docs/chore/test。`tools/ship.ps1` 会校验，不合规拒绝提交。
- **一次一模块一提交**，禁止攒大提交（赛题明文要求）。
- **`.ps1` 必须 UTF-8 with BOM**（PowerShell 5.1 无 BOM 会乱码）。
- **JSON 解析注意 BOM**：Windows 工具可能写入 `\uFEFF`，解析前 `replace(/^\uFEFF/,"")`。
- **改 `.env` 后 dev 进程会退出**（`Reload env` 后 exit 1），需重启。
- **中文路径/中文文案不要写进 `.ps1` 源码**（编码陷阱），放进数据文件再读取。

## 8. 如何跑起来（10 分钟）

```bash
npm ci                    # 国内先设 npmmirror 镜像
cp .env.example .env      # Key 可留空
npm run demo              # = npm run seed && next dev
# 打开 http://localhost:3000
```

环境硬要求：**Node ≥ 24.15**。实测从零到可用约 42 秒（`docs/16-复现手册.md` 有逐步骤耗时）。

验收命令：

```bash
npm run typecheck         # tsc --noEmit，必须 0
npm run seed              # 跑两次，第二次「新增 0 条」
npm run build             # 必须成功，且 /api/papers 为 Dynamic 非 Static
```

## 9. 已知环境坑（踩过，勿重踩）

| 坑 | 说明 |
|---|---|
| arXiv 周末不更新 | 周日抓取返回空 feed，定时任务要处理空跑 |
| arXiv 查询编码 | 用字面量 `all:facade+AND+cat:cs.CV`，把冒号编码成 `%3A` 会返回 0 条 |
| OpenAlex 检索 | 用 `filter=title.search:<标题>`；`search=` 会混入无关高引论文 |
| 谷歌学术 | **无公开 API**，只做详情页跳转，不抓取；引用数来自 OpenAlex |
| 供应商错配 | Key 的 base URL 与模型名必须同源（硅基流动的 Key 配 `api.siliconflow.cn/v1`） |
| 生产模式 404 | 缺失 id 返回 200（Partial Prerender 行为），页面仍显示未找到；已知不修 |

## 10. 给 Codex 的开场白（可直接粘贴）

```
读 docs/19-交接给Codex.md。用五句话复述：
这个项目是做什么的、当前做到哪、技术栈和不可改项、架构如何分层、
以及你最该注意的三条 Next 16 坑。复述完停下，等我指令。
```

## 11. 文档索引（需要细节时再读）

| 需求 | 读哪份 |
|---|---|
| 怎么跑、环境、FAQ、验收断言 | `README.md`、`docs/16-复现手册.md` |
| 从零重建的逐步提示词 | `docs/17-从零搭建手册（引导者版）.md` |
| 每轮开发的规格（边界/验收/美化上限） | `docs/15-逐轮执行规格.md` |
| 六行合同、元指令、返工纪律 | `docs/09-指挥手册.md` |
| 双模式、回放层、演进脚本规范 | `docs/11-可复现架构.md` |
| 保真度方法论、等价判据 | `docs/14-复现保真度.md` |
| 评分权重与时间分配 | `docs/07-评分权重与交付物.md` |
| Next 16 破坏性变更速查 | `docs/08-Next16速查.md` |
| 每个模块的合同/产出/踩坑 | `replay/01~08` |
| 全部交互记录 | `prompts/log.md` |
| 跨会话状态 | `docs/项目中控.md` |
