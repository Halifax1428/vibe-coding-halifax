# 海洲

> 面向**建筑立面图像分割**方向的论文筛选工具。
> 你的领域一周只来 1 篇新论文，但你积压了几十篇没读——**海洲**用「折半筛选」把 20 篇在 3 次点击内收敛到 3 篇，再人工确认入知识库，最后导出。

**参赛信息**：2026 第九届传智杯 · AI创新应用挑战赛（个人赛）· **国赛（决赛）** · 作品提交截止 2026-12-27

> 📄 **完整复现手册见 [`docs/16-复现手册.md`](docs/16-复现手册.md)**——含"还原 / 重建 / 回放"三种口径、验收断言表与已知差异。
> 🤖 **给新 AI 代理的项目简报见 [`docs/19-交接给Codex.md`](docs/19-交接给Codex.md)**——一次读完全貌，需要细节再按索引跳转。

---

## 复现性声明

本作品的全部代码、数据快照与过程记录均可被独立验证。逐项承诺：

| # | 承诺 | 验证方式 |
|---|---|---|
| 1 | **可运行**：干净环境三条命令起服务 | `git clone` → `npm ci` → `npm run demo`，实测 **42 秒**（见第一节） |
| 2 | **可断网**：REPLAY 模式零外部请求 | 拔网线后仍能走完「折半 → 入库 → 导出」 |
| 3 | **可追溯**：一模块一提交 | **59 次提交**，每条带 `[P-编号]`，对应 `prompts/log.md` 的一条记录 |
| 4 | **可重建**：仅凭文档可重建等价系统 | `replay/01`~`replay/08` 含合同原文、产出、**真实验证输出**、踩坑 |
| 5 | **可回放**：模型输出可复现 | 全部调用按 `prompt_hash` 落 `llm_calls`，重跑命中缓存 |

**不承诺项（如实声明）**：视觉还原不保证逐像素一致；未在 macOS / Linux 实测；缺失 id 在生产模式下返回 200 而非 404（见 `docs/16` 第八节）。

---

---

## 一、10 分钟极速复现

### 前置条件

| 项 | 要求 | 检查命令 |
|---|---|---|
| Node.js | **≥ 24.15**（用内置 `node:sqlite`，低版本会失败） | `node -v` |
| npm | ≥ 10 | `npm -v` |
| 网络 | 首次安装依赖需要；**跑起来之后可断网** | — |

> 国内网络建议先设镜像，否则 `npm ci` 可能超过 10 分钟：
> `npm config set registry https://registry.npmmirror.com`

### 三步启动

```bash
# 1. 取代码（提交前请把 <repo-url> 替换为实际的公开仓库地址）
git clone <repo-url> haizhou
cd haizhou

# 2. 装依赖（版本锁定在 package-lock.json，不要用 npm install）
npm ci

# 3. 一条命令：灌种子 + 起服务
npm run demo
```

看到 `Ready in ~500ms` 后打开 **http://localhost:3000**。

### 实测耗时（2026-11-09 亲自跑过）

按上面这套命令，从零克隆到页面可访问：

| 步骤 | 耗时 |
|---|---|
| `git clone` | 0.7s |
| `npm ci`（363 包，走 npmmirror） | **38.7s** |
| `npm run seed` | 0.7s |
| `npm run dev` → `Ready` | 0.4s |
| 首次页面响应 | 0.8s |
| **合计** | **约 42 秒** |

> 说明：本机 npm 缓存已热。缓存冷的机器下载依赖按 2–4 分钟估，仍在 10 分钟预算内。
> 测试环境：Windows 11 / Node v24.15.0 / npm 11.12.1。
> 完整记录见 `replay/06-复现演练.md`。

**应该看到什么**（这就是复现成功的判据）：

- 首页顶部有 `● 实时 · 有 Key` / `○ 离线 · 断网可用` 切换
- 「今日」区域三张卡片：今日新增、待读积压、已入库（数字非 0）
- 「子项目清单 S1–S11」全是绿色「已完成」
- 右侧有 **AI 助手** 面板
- 浏览器控制台无红色报错

### 环境变量模板（全部可留空）

```bash
# Windows
copy .env.example .env
# macOS / Linux
cp .env.example .env
```

`.env.example` 全文如下（可直接复制）：

```ini
# ---- 运行模式 ----
# 1 = REPLAY：不联网，读本地快照与 LLM 缓存（评委复现时用这个）
# 0 = LIVE：真实调用 arXiv / OpenAlex / 大模型
DEMO_MODE=1

# ---- 大模型 ----
# 必须「服务商 base URL + 该服务商的模型名」配对，混搭会 401
# ① 硅基流动 https://api.siliconflow.cn/v1     模型形如 deepseek-ai/DeepSeek-V3
# ② DeepSeek 官方 https://api.deepseek.com/v1  模型只能是 deepseek-chat / deepseek-reasoner
# ③ 智谱 https://open.bigmodel.cn/api/paas/v4  模型形如 glm-4-flash
LLM_BASE_URL=https://api.siliconflow.cn/v1
LLM_API_KEY=
LLM_MODEL=deepseek-ai/DeepSeek-V4.1-Flash

# ---- 数据库（可留空，默认 data/paperdaily.db）----
# PAPERDAILY_DB=
```

| 变量 | 必填 | 留空会怎样 |
|---|---|---|
| `LLM_BASE_URL` | 否 | 降级为规则打分，界面标「规则打分（降级）」 |
| `LLM_API_KEY` | 否 | 同上；**功能不中断**，这是刻意的设计 |
| `LLM_MODEL` | 否 | 用默认值 |
| `DEMO_MODE` | 否 | 默认 `1`（离线回放） |
| `PAPERDAILY_DB` | 否 | 默认 `data/paperdaily.db` |

**注意 `.env` 与 API Key 必须同源**：硅基流动的 Key 配 `https://api.siliconflow.cn/v1`，DeepSeek 官方配 `https://api.deepseek.com/v1`，混搭会 401。

### 常见问题

| 现象 | 原因 | 解决 |
|---|---|---|
| `npm run dev` 起不来，提示端口占用 | 3000 被别人占了 | `npm run dev -- -p 3001` |
| 页面能开但没有论文 | 没灌种子 | `npm run seed` |
| 改完 `.env` 没生效 | Next 只在启动时读 `.env` | 重启 `npm run dev` |
| `node:sqlite` 报错 | Node 版本低于 24 | 升级 Node，或用 `nvm use 24` |
| `npm ci` 卡住 | 官方源太慢 | 按上文设 npmmirror 镜像 |
| 右侧 AI 面板只回规则话术 | 没配 Key 或选了「离线」 | 填 Key 并重启，或切到「实时」 |

---

## 二、这个产品解决什么问题

**痛点**：细分研究方向（如建筑立面图像分割）的 arXiv 论文一年只有 36 篇，约 3 篇/月。所以真正的问题不是"信息过载"，而是**"积压了几十篇，不知道今天从哪篇开始读"**。

**解法**：不是"AI 帮你列清单"，而是**用最少的判断次数决定读什么**。

```
20 篇  →  10 篇  →  5 篇  →  3 篇        （每轮点一次"更像这一半"）
                                    ↓
                            人工确认 → 知识库 → 导出 JSON/MD
```

数学上是从 20 次逐篇判断压缩到 **3 次决策**（log₂N）。

### 检索方向可配置

方向**不写死在代码里**。`/papers` 页右上角「检索方向」可以改：

| 字段 | 说明 | 例 |
|---|---|---|
| 方向名称 | 只影响展示文案 | 建筑立面图像分割 |
| arXiv 查询串 | 真正决定抓什么 | `all:facade+AND+cat:cs.CV` |
| 优先有代码 | 默认开启，列表默认只显示带公开代码库的论文 | — |

改完保存，下一次「刷新」按新方向抓取。设置存在 `settings` 表，重启不丢。

### 数据源选择（含一处硬约束）

| 源 | 用途 | 状态 |
|---|---|---|
| **arXiv** | 抓取入口：摘要、comment、代码库链接 | ✅ 可用 |
| **OpenAlex** | 权威补全：venue、引用数 | ✅ 可用 |
| **Google Scholar** | 只做详情页跳转 | ⚠️ **无公开 API** |

**为什么不用 Google Scholar 当数据源**：它没有公开 API，程序化访问会触发 CAPTCHA 并违反其条款。所以本项目在详情页提供「在 Google Scholar 搜索这篇 ↗」跳转，但**不抓取**。引用数改由 OpenAlex 提供（免费、无需 Key）。

### 公开代码库识别

arXiv 的 `comment` 字段和摘要里经常直接写仓库地址。抓取时会解析：

```
正则匹配 github.com / gitlab.com / huggingface.co
→ 存进 papers.code_url 与 has_code
→ 列表显示「有代码」徽标，详情页给可点链接
```

实测一页 40 篇里能识别出 **8 篇**带公开代码库的论文。

### 80/20：利用 vs 探索

| 通道 | 占比 | 做什么 |
|---|---|---|
| 折半筛选 | 80% | 纯利用——按你的偏好快速收敛，追求效率 |
| 探索推荐 | 20% | 故意给与画像**匹配度最低**的 2 篇，防止信息茧房 |

两条通道分开，因为把探索掺进折半会让每一轮的选择目标变模糊。

---

## 三、页面与接口

### 页面

| 路径 | 作用 |
|---|---|
| `/` | 今日看板：新增 / 积压 / 建议 5 篇 + 子项目进度 |
| `/papers` | 全部论文、关键词过滤、抓取、补全 venue |
| `/paper/[id]` | 单篇详情 + AI 相关性打分（实时/离线） |
| `/halving` | 折半筛选：两半并排、特征标签、进度条、可撤销 |
| `/knowledge` | 知识库：入库列表、已弃可恢复、勾选导出 |
| `/profile` | 偏好画像：标签权重可编辑、冷启动、探索推荐 |

### 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/papers` | 列表 + 状态统计 + 当前模式 |
| POST | `/api/fetch-arxiv` | 抓 arXiv；离线读快照 |
| POST | `/api/score` | 单篇打分 |
| POST | `/api/halving` | 折半状态机（choose / undo / reset） |
| GET·PATCH | `/api/profile` | 读/改画像 |
| POST | `/api/profile/bootstrap` | 冷启动 |
| POST | `/api/enrich` | OpenAlex 补 venue 与引用 |
| PATCH | `/api/papers/[id]/status` | 状态流转 |
| POST | `/api/export` | 导出 JSON / Markdown |
| GET | `/api/dashboard` | 看板数据 |
| POST | `/api/chat` | 右侧 AI 面板（只允许跳转白名单路径） |

### 双模式

| 模式 | 外部请求 | 数据来源 |
|---|---|---|
| **实时** | arXiv / OpenAlex / 大模型 全实调 | 实时 |
| **离线** | **零外部请求** | 本地快照 + LLM 缓存 + 规则打分 |

离线不是降级，是**可复现的证据**：断网机器上仍能走完「折半 → 入库 → 导出」，看到的是真实跑过的数据。

---

## 四、技术栈

| 层 | 选择 | 为什么 |
|---|---|---|
| 框架 | Next.js 16.4.3（App Router） | 前后端一个仓库，部署一个单位 |
| 语言 | TypeScript | `tsc` 是 AI 改错类型时的自动护栏 |
| 样式 | Tailwind v4 | AI 生成质量高；不引 UI 组件库 |
| 存储 | **`node:sqlite`**（Node 24 内置） | 零依赖、无本地编译——评委机器上不会因 native 模块编译失败 |
| 模型 | OpenAI 兼容接口 | 换厂商只改三个环境变量 |

### 依赖清单（363 个包，版本锁定于 package-lock.json）

**运行时依赖**

| 包 | 版本 | 用途 |
|---|---|---|
| `next` | 16.4.3 | 框架（App Router / Route Handler / Turbopack） |
| `react` / `react-dom` | 19.3.0 | 视图层 |

**开发依赖**

| 包 | 版本 | 用途 |
|---|---|---|
| `typescript` | ^5 | 类型检查（`npm run typecheck`） |
| `tailwindcss` / `@tailwindcss/turbopack` | ^4 | 样式 |
| `eslint` / `eslint-config-next` | ^9 / 16.4.3 | 静态检查 |
| `@types/node` | ^24 | `node:sqlite` 的类型定义（低于 22 无此模块类型） |
| `@types/react` / `@types/react-dom` | ^19 | React 类型 |

**零原生依赖**：不使用 `better-sqlite3` 等需要本地编译的模块，`npm ci` 在任意平台都不会因缺少编译工具链而失败。
**外部数据源**：arXiv API（无需 Key）、OpenAlex（无需 Key）、OpenAI 兼容大模型接口（可选）。

---

## 五、目录

```
app/                 页面与 API 路由
components/          AppShell（左右分栏）/ ChatPanel / ModeSwitch / ScorePanel
lib/
  db.ts              node:sqlite 单例 + 建表（每次取连接都幂等执行）
  llm.ts             ★ 全项目唯一的模型入口（含回放与降级）
  chat.ts            右侧 AI 面板的控制协议（路径白名单 + 规则降级）
  halving.ts         确定性二分、特征、收敛
  text.ts            领域词表、画像推导、探索挑选
  arxiv.ts / openalex.ts   外部数据源
scripts/seed.mjs     幂等灌种子
seed/papers.json     20 篇真实 arXiv 论文快照（随仓库提交）
replay/              演进脚本：每个模块的合同、产出、验证、踩坑
prompts/log.md       每次 Prompt 的摘要索引
docs/                选题、评分权重、可复现架构、指挥手册等
data/paperdaily.db   本地数据库（gitignore，由 seed 生成；文件名沿用旧代号，内部标识不改以兼容已有数据）
```

---

## 六、演进档案（可复现性证据）

| 位置 | 内容 |
|---|---|
| `replay/01` ~ `replay/05` | 每个模块的：合同原文 / 执行顺序 / 产出 / **真实验证输出** / 踩坑 |
| `prompts/log.md` | 每次 Prompt 的目标、上下文、产出、决策（自动生成） |
| `docs/14-复现保真度.md` | 怎么保证"换个人也能重建"的四条杠杆 |
| `docs/11-可复现架构.md` | 双模式、LLM 回放层、演进脚本规范 |
| `git log` | 一模块一提交，**禁止一次性提交** |

**重建（不是还原）的验证方式**：只读 `replay/` 与 `docs/`，不看代码，重写一遍，然后跑下面的自检。

---

## 七、自检

```bash
npm run typecheck     # tsc --noEmit，应为 0
npm run seed          # 跑两次，第二次应显示"本次新增 0 条"
```

接口自检：

```bash
curl http://localhost:3000/api/papers     # count=20
curl http://localhost:3000/api/dashboard  # 含 todayNew / backlog / kept
```

---

## 八、已知限制

1. **对话历史不持久化**——右侧面板刷新即清空，演示够用，不是产品级。
2. **没有多用户/鉴权**——V1 边界，见 `docs/04`。
3. **定时刷新（S11）未做**——演示不依赖它。
4. **折半特征目前是规则生成**（年份 / benchmark / 关键词），接模型属于 V2。
5. 未做知识库问答（RAG 检索），V1 只做导出。
