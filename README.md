# 海洲

海洲面向建筑立面图像分割方向的研究者，帮助用户从新增论文与待读积压中筛选值得阅读的论文，并将筛选结果沉淀到个人知识库。

核心路径：配置检索方向 → 获取和查看论文 → 折半筛选 → 人工确认 → 知识库 → 导出。

## 功能

- OpenAlex 正式论文主检索、arXiv 预印本补充与离线种子数据；Crossref 与 OpenAlex 双源出版元数据核验。
- Web of Science（WoS）本地证据导入：用户在合法机构会话中导出 RIS 后，按 DOI 精确匹配优先、规范化标题完全一致兜底关联；详情保留 WoS 导出数据库、分类字段、Accession Number、导出时被引与人工检索入口。
- 论文列表、详情、模型相关性评分，以及基于 LetPub 展示数据的 JCR Q1–Q4 分区筛选。
- 折半筛选、撤销/重置及 AI 半区归纳。
- 偏好画像、知识库状态管理和 JSON/Markdown 导出。
- 实时与离线模式；离线模式使用本地数据和缓存，不依赖外部模型服务。
- Crossref 候选须为唯一精确标题且出版类型为期刊/会议论文；来源冲突不自动选边。实时抓取后自动核验：仅对已精确匹配的期刊按 ISSN 查询 LetPub，并展示 JIF、JCR 分区、SCIE 与期刊 OA；OpenAlex 的论文 OA 单独标注。
- LetPub 数据是便于筛选的第三方展示信息，不是 Clarivate 官方认证或实时权威数据。界面保留来源链接、期刊身份与数据年份，参赛/研究决策前应人工核对；未精确匹配、会议或来源失败均不推测指标。
- WoS 不使用网页爬取、账号密码、Cookie 或后台复用浏览器会话。普通 WoS 账号不等同 API 授权；当前版本只接收用户主动导出的 RIS，原始导出文件不写入数据库或仓库，离线模式可展示已导入证据但不发 WoS 网络请求。

## 本地运行

前置条件：Node.js 24.15 或更新版本、npm 10 或更新版本。

```bash
# Windows PowerShell
Copy-Item .env.example .env
# macOS / Linux
cp .env.example .env
npm ci
npm run seed
npm run dev
```

在浏览器打开 `http://localhost:3000`。如不需要模型功能，可将 `.env` 中的 API Key 留空。

也可以运行 `npm run demo`，它会先灌入种子数据再启动开发服务器。

## 配置

`.env.example` 提供配置模板。`LLM_BASE_URL`、`LLM_API_KEY` 与 `LLM_MODEL` 用于可选的模型调用；不配置密钥时，相关功能应走可见的规则降级路径。`OPENALEX_API_KEY` 与 `OPENALEX_MAILTO` 可选，建议实时检索时配置自己的 OpenAlex Key，避免共用匿名额度。`DEMO_MODE=1` 使用离线模式，`DEMO_MODE=0` 启用实时数据与模型请求。`PAPERDAILY_DB` 可选，默认数据库为 `data/paperdaily.db`。

不要将 `.env`、真实密钥或个人数据提交到仓库。修改环境变量后需重启开发服务器。

### 导入 WoS 证据

1. 在浏览器中自行登录学校/机构的 Web of Science，检索 `Web of Science Core Collection` 并按你的标准筛选。
2. 从 WoS 导出为 `RIS`（建议选择完整记录）；系统不会读取你的账号、密码或浏览器 Cookie。
3. 在 `/papers` 的「Web of Science 本地核验」区域选择 `.ris` 文件并点击「导入 WoS RIS」。
4. 导入结果会区分 DOI 精确关联、标题精确关联、未关联及多候选冲突；多候选不会自动并入论文。原始 RIS 文件不会存储，系统仅保存文件 SHA-256 和最小核验字段。

## 项目结构

| 路径 | 用途 |
|---|---|
| `app/`、`components/` | 页面、API 与界面组件 |
| `lib/` | 领域逻辑、数据访问、外部服务和模型调用 |
| `seed/`、`scripts/` | 固定样例数据及种子导入 |
| `prompts/`、`replay/`、`evidence/` | 真实 Prompt 索引、演进步骤和过程证据 |
| `docs/` | 当前产品基准、协作约定、架构与复现说明 |

## 验证

```bash
npm run typecheck
npm run build
npm run seed
```

种子导入可重复运行；检查具体数据量和用户流程时，按 `docs/16-复现手册.md` 操作。每项验证结论均以实际命令输出或操作记录为准。

## 文档索引

- `docs/项目中控.md`：当前状态、已定决策、下一步与已知问题。
- `docs/06-项目交付基准.md`：产品闭环、工程质量、复现和交付标准。
- `docs/09-指挥手册.md`：任务合同、执行边界和验收方式。
- `docs/11-可复现架构.md`、`docs/14-复现保真度.md`：运行模式与可复现设计。
- `docs/15-逐轮执行规格.md`、`docs/16-复现手册.md`：维护操作与本地复现步骤。
- `docs/20-产品打磨与最终交付计划.md`：当前收尾顺序。

## 当前限制

- 当前版本面向单用户本地使用，没有账号与权限系统。
- 对话历史不在产品内持久化。
- 知识库支持管理和导出，暂不提供知识库问答。
- OpenAlex 是主检索入口，arXiv 仅用于补充预印本；实时检索、元数据核验与模型调用依赖外部服务可用性，核心页面提供离线/降级路径。
- 出版来源与 DOI 来自精确匹配的公开元数据；LetPub 的 JIF/JCR/SCIE/期刊 OA 结果按期刊 ISSN 命中并标出数据周期，OpenAlex 论文 OA 与期刊 OA 分开；会议不显示期刊 JIF/JCR。
- LetPub 页面结构、公开访问和覆盖范围可能变化；抓取失败、缺少 ISSN 或无唯一期刊匹配时保留人工核对入口，不据此推断论文质量。
- WoS 证据覆盖范围取决于你导出的 WoS 结果和学校订阅。未关联 WoS 记录只表示本地尚无导入证据，不能直接推断“未收录”或“低质量”。
