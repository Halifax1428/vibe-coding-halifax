# -*- coding: utf-8 -*-
"""Generate the current Haizhou technical document."""

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

CN = "Microsoft YaHei"
SERIF = "SimSun"
MONO = "Consolas"
BLUE = "1F3B63"
MID_BLUE = "2E4B75"

doc = Document()
section = doc.sections[0]
section.page_width, section.page_height = Cm(21), Cm(29.7)
section.top_margin = section.bottom_margin = Cm(1.8)
section.left_margin = section.right_margin = Cm(2.05)

normal = doc.styles["Normal"]
normal.font.name = CN
normal.font.size = Pt(10.5)
normal.element.rPr.rFonts.set(qn("w:eastAsia"), CN)
normal.paragraph_format.line_spacing = 1.28
normal.paragraph_format.space_after = Pt(4)


def font(run, name=SERIF, size=None, bold=None, color=None):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    if size:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color:
        run.font.color.rgb = RGBColor.from_string(color)


def shade(p, color="F7F9FC"):
    props = p._p.get_or_add_pPr()
    node = OxmlElement("w:shd")
    node.set(qn("w:val"), "clear")
    node.set(qn("w:color"), "auto")
    node.set(qn("w:fill"), color)
    props.append(node)


def keep(p):
    node = OxmlElement("w:keepNext")
    p._p.get_or_add_pPr().append(node)


def h1(text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(6)
    keep(p)
    font(p.add_run(text), CN, 15, True, BLUE)


def h2(text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(3)
    keep(p)
    font(p.add_run(text), CN, 11.5, True, MID_BLUE)


def para(text):
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Pt(21)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    font(p.add_run(text))


def lead(text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Pt(10)
    p.paragraph_format.right_indent = Pt(10)
    p.paragraph_format.space_after = Pt(5)
    shade(p)
    font(p.add_run(text), SERIF, 10.5, True)


def bullets(items):
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.space_after = Pt(2)
        font(p.add_run(item), SERIF, 10)


def code(text):
    for line in text.strip("\n").split("\n"):
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Pt(11)
        p.paragraph_format.right_indent = Pt(11)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.05
        shade(p, "F2F2F2")
        font(p.add_run(line or " "), MONO, 8.2)
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def table(headers, rows, widths=None):
    tbl = doc.add_table(rows=1, cols=len(headers))
    tbl.style = "Table Grid"
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, value in enumerate(headers):
        cell = tbl.rows[0].cells[i]
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        cell.text = ""
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        shade(p, "E8EEF7")
        font(p.add_run(str(value)), CN, 8.5, True)
    for row in rows:
        cells = tbl.add_row().cells
        for i, value in enumerate(row):
            cell = cells[i]
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            cell.text = ""
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            font(p.add_run(str(value)), SERIF, 8.5)
    if widths:
        for i, width in enumerate(widths):
            for row in tbl.rows:
                row.cells[i].width = Cm(width)
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def caption(text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(3)
    font(p.add_run(text), SERIF, 8.3, color="666666")


def br():
    doc.add_page_break()


def page_number(footer):
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    font(footer.add_run("海洲 技术文档 | 第 "), SERIF, 8, color="666666")
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    footer._p.append(field)
    font(footer.add_run(" 页"), SERIF, 8, color="666666")


for _ in range(7):
    doc.add_paragraph()
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
font(p.add_run("海　洲"), CN, 36, True, BLUE)
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
font(p.add_run("面向建筑立面图像分割研究者的论文筛选与知识管理工具"), CN, 13)
doc.add_paragraph()
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
font(p.add_run("技 术 文 档"), CN, 18, True)
for _ in range(7):
    doc.add_paragraph()
for item in [
    "版本：2026 年 12 月 18 日",
    "文档范围：意图控制策略、架构设计、可复现性论证",
    "实现基线：Git 提交 74c33a0",
]:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    font(p.add_run(item), SERIF, 10.5)
br()

h1("目　录")
for number, title in [
    ("1", "项目概要与设计目标"),
    ("2", "意图控制策略：把自然语言要求变成可验收约束"),
    ("3", "架构设计：AI 生成代码如何保持可控"),
    ("4", "可复现性论证：还原、回放与重建"),
    ("5", "工程质量、安全边界与局限"),
    ("A", "附录 A　关键接口与模块职责"),
    ("B", "附录 B　证据地图与人工验收"),
    ("C", "附录 C　提交前检查清单"),
]:
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(5)
    font(p.add_run(f"{number}　{title}"), SERIF, 11)
lead("阅读说明：本文只陈述当前仓库可核对的事实。模型输出和外部数据源会变化，本文明确区分固定输入、实时服务、缓存回放、人工核对和未保证事项。")
br()

h1("1　项目概要与设计目标")
h2("1.1　问题与产品定位")
para("建筑立面图像分割研究者同时面对新增论文、历史待读论文和不完整的出版信息。逐篇阅读标题与摘要既耗时，也难解释一篇论文为何值得优先阅读。海洲将任务拆为两个阶段：先以确定性折半筛选收敛候选池，再以人工确认和可审计证据沉淀到个人知识库。")
lead("产品主路径：配置方向 -> 获取与查看论文 -> 折半筛选 -> 人工确认 -> 知识库 -> 可审计导出。")
table(
    ["阶段", "用户动作", "系统给出的可核对结果"],
    [
        ["获取", "实时抓取正式论文或补充预印本；离线读取固定数据", "来源标签、快照或离线提示"],
        ["核验", "触发来源与指标补全", "Crossref/OpenAlex 精确匹配状态、期刊或会议证据"],
        ["筛选", "在 A/B 两半中选择更符合意图的一半", "确定性淘汰记录、可撤销的轮次状态"],
        ["沉淀", "将论文标记为已入库并导出", "JSON/Markdown 阅读清单与人工核对链接"],
    ],
    [2.2, 6.4, 8.0],
)
caption("表 1-1　产品闭环")

h2("1.2　核心创新点")
table(
    ["创新点", "实现方式", "避免的问题"],
    [
        ["对比式折半筛选", "固定排序交错分组，选择更符合目标的一半，阈值为 3 篇", "逐篇判断疲劳和随机分组不可复现"],
        ["证据分层阅读", "区分已核验期刊、已核验会议、待核验、冲突和仅预印本", "把来源缺失误写成低质量"],
        ["双模式 AI 协同", "实时调用、缓存回放、规则降级共用唯一模型入口", "无密钥或断网时主流程失效"],
        ["本地 WoS 证据轨", "导入 RIS，DOI 优先、标题完全一致兜底关联", "未授权网页爬取与无法审计的结论"],
        ["可审计导出", "导出最小出版、指标、OA、WoS 与核对链接字段", "离开页面后数据失去出处"],
    ],
    [3.0, 7.4, 6.2],
)
caption("表 1-2　产品创新与边界")

h2("1.3　数据来源与质量判定")
para("OpenAlex 是正式论文主检索源，arXiv 仅作为预印本补充。出版信息由 Crossref 与 OpenAlex 进行精确标题核验；若两者 venue 不一致，系统标记来源冲突而不自动选择。仅对 Crossref 已确认为期刊且具备 ISSN 的记录，才按 ISSN 查询 LetPub 展示的 JIF、JCR 分区、SCIE 与期刊 OA。会议论文需要 DOI、会议或论文集名称和出版年，但不显示 JCR、SCIE 或 JIF。")
table(
    ["对象", "优先阅读或展示条件", "明确不做的推断"],
    [
        ["期刊论文", "精确 DOI/ISSN + LetPub ISSN 精确展示 SCIE 与 JCR Q1/Q2", "未命中时不猜测 JIF、JCR 或 SCIE"],
        ["会议论文", "精确会议 DOI + 名称 + 出版年", "不以 JCR、SCIE、JIF 评价会议"],
        ["预印本", "保留 arXiv 来源与人工核对入口", "不当作正式期刊或会议证明"],
        ["WoS 证据", "用户合法会话导出的 RIS 与论文严格关联", "未关联不等于未收录或低质量"],
    ],
    [2.5, 8.0, 6.1],
)
caption("表 1-3　论文质量判定边界")

h1("2　意图控制策略：把自然语言要求变成可验收约束")
h2("2.1　基本原则：AI 负责生成，人负责约束")
para("项目不把 AI 当作一次性代码生成器，而当作受约束的实现代理。人类控制目标、上下文、变更边界、不变量、验收方法和停止条件；AI 在约束内提出方案、生成代码、报告风险并依据真实输出修复。要求不完整时，先补齐合同而不是直接修改代码。")
table(
    ["控制层", "人类提供的内容", "AI 必须返回或遵守的内容"],
    [
        ["目标层", "用户、场景、可见结果", "可执行范围与不做事项"],
        ["上下文层", "文件、接口、数据、报错原文、既有决策", "基于现有代码的最小改动方案"],
        ["边界层", "允许改动的文件和只读区域", "白名单 diff，不顺手重构"],
        ["验证层", "可失败的断言、命令和人工操作", "真实输出、未验证项与风险"],
        ["演进层", "一次只做一个模块并记录提交", "可回溯的提交和过程材料"],
    ],
    [2.2, 6.8, 7.6],
)
caption("表 2-1　AI 协同控制层")

h2("2.2　六行合同：每次改动的最小 Prompt 骨架")
para("超过简单文案调整的任务先使用六行合同。它把“我想要什么”转为第三方可以判断的工程约束，避免 AI 用看似合理的方式填补未说明部分。")
code("""
【目标】完成后，谁在什么页面能看到或完成什么动作？
【输入】涉及哪些既有文件、类型、接口、数据和错误现象？
【边界】只允许改哪些文件？哪些文件或行为只读？
【不变量】接口、状态机、数据语义、离线行为中哪些不能变化？
【验收】哪些命令、接口返回或浏览器现象可以证明成功？
【停止】完成后停在哪里？哪些建议仅报告、不实施？
""")
table(
    ["合同项", "约束效果", "实际例子"],
    [
        ["边界", "缩小 diff，减少无关回归", "AI 半区归纳阶段只修改折半页面与对应路由"],
        ["不变量", "保护已经验收的行为", "选择、撤销、重置和确定性分组不重写"],
        ["验收", "用事实替代“已完成”", "缓存命中不新增调用；离线无缓存走规则路径"],
        ["停止线", "防止功能蔓延", "WoS 只接收 RIS，不接管网页登录态"],
    ],
    [2.0, 6.2, 8.4],
)
caption("表 2-2　六行合同落地")

h2("2.3　上下文管理：短 Prompt 不等于少信息")
para("上下文按稳定度分层。协作规则放在 AGENTS.md 和项目中控；架构、复现和验收放在 docs；本轮白名单、现象和测试输入放在任务合同；不稳定的外部返回与密钥永不写入过程材料。新会话先读取项目中控和相关模块文档，避免只依赖聊天窗口记忆。")
table(
    ["载体", "承担内容", "使用时机"],
    [
        ["AGENTS.md", "协作规则、Next.js 文档优先、报告格式", "所有代码改动前"],
        ["docs/项目中控.md", "当前状态、已定决策、已知问题、下一步", "每次会话开始和结束"],
        ["replay/", "模块合同、执行顺序、验证与踩坑", "重建或追踪设计来源"],
        ["prompts/log.md", "目标、上下文、产出、决策索引", "核对 Prompt 与演进关系"],
        ["evidence/对话快照", "原始对话与截图", "展示完整 Prompt 链或复核真实过程"],
    ],
    [3.2, 7.2, 6.2],
)
caption("表 2-3　上下文分层")

h2("2.4　三条真实 Prompt 链及其修复闭环")
para("下表对应 evidence/对话快照中的真实链路。本文摘录“意图 - 约束 - 验证 - 修复”结构，完整原始内容仍保留在对应文件中，不把后期整理伪装成当时对话。")
table(
    ["链路", "意图与约束", "修复和可核对结果"],
    [
        ["折半筛选与状态机", "先交付筛选、入库、导出主流程；分组不得随机，状态必须落库", "补齐 status_log；选择、撤销、重置均由同一状态构建逻辑恢复"],
        ["LLM 双模式与供应商错配", "模型调用只有一个入口；无 Key 或调用失败时页面仍可用", "确认 base URL 与模型名同源；保留缓存与规则降级"],
        ["构建期静态化排查", "详情缺失时保持 404；生产接口不得冻结为构建快照", "查阅 Next 16 本地文档后设置请求期边界，并复核构建路由表"],
    ],
    [3.2, 6.7, 6.7],
)
caption("表 2-4　精选 Prompt 链的闭环证据")

h1("3　架构设计：AI 生成代码如何保持可控")
h2("3.1　分层架构与依赖方向")
code("""
浏览器页面与组件
  -> Route Handler：输入校验、模式判断、任务编排
    -> 领域模块：折半、出版证据、模型、RIS、外部数据解析
      -> 数据访问：node:sqlite、固定种子、快照、调用缓存、审计记录
        -> 实时外部服务：OpenAlex / arXiv / Crossref / LetPub / 可配置 LLM
""")
para("页面不直接访问第三方服务或数据库；Route Handler 不复制领域算法；领域模块不依赖页面组件。这一方向限制使 AI 修改某一功能时被限制在对应层内。论文证据状态由 lib/publication-evidence.ts 统一推导，页面只渲染结构化状态而不自行解释 JCR、SCIE 或会议规则。")
table(
    ["层", "代表位置", "约束"],
    [
        ["页面与组件", "app/papers、app/halving、app/knowledge、components", "负责加载、失败、禁用和来源提示，不直接拼外部请求"],
        ["接口层", "app/api/*/route.ts", "校验输入、调用领域函数、返回稳定 JSON 或流"],
        ["领域层", "lib/llm、lib/halving、lib/publication-evidence、lib/wos", "纯逻辑优先；外部调用和解析集中管理"],
        ["存储层", "lib/db.ts、seed、scripts/seed.mjs", "统一连接、固定种子、缓存和最小审计字段"],
    ],
    [2.5, 6.2, 7.9],
)
caption("表 3-1　分层职责与约束")

h2("3.2　确定性折半状态机")
para("候选论文按 id 排序后交错分入 A/B 两半，不使用随机数；每次选择只写入 chosen 与 eliminated 的论文 id；当前状态由 inbox 与历史 decisions 重建。撤销删除最后一条决策，重置清空决策，因此结果可解释、可回退，也可在刷新后恢复。")
code("""
inbox papers + decisions
  -> 计算已淘汰 id 集合
  -> 得到 remaining
  -> remaining > 3：按固定顺序切为 A / B
  -> 用户 choose：写入 chosen / eliminated
  -> undo / reset：删除最后一轮 / 清空决策
""")
para("AI 半区归纳只是对已确定 A/B 内容的附加说明，不参与分组与淘汰。请求通过序号守卫防止模式切换、重新加载或推进轮次后旧响应覆盖新状态；请求期间按钮禁用，避免重复提交。")

h2("3.3　模型唯一入口与三条路径")
para("lib/llm.ts 是模型调用唯一入口。模型供应商、base URL、密钥、超时、请求体、响应解析、缓存、流式事件和规则降级均在此收敛。业务路由只能调用该入口，不能自行发起 chat/completions 请求。")
table(
    ["模式", "前置条件", "执行路径", "来源标记"],
    [
        ["live", "已配置可用密钥", "请求模型，成功后记录可回放结果", "live"],
        ["replay", "缓存命中", "只读取本地 llm_calls，不访问外部网络", "cache"],
        ["replay", "缓存未命中", "使用确定性领域词规则，不访问外部网络", "heuristic"],
        ["live", "无密钥、超时、失败或无效输出", "显示可读说明并降级为规则路径", "heuristic"],
    ],
    [2.0, 3.7, 7.1, 3.8],
)
caption("表 3-2　模型调用与降级路径")
para("本系统不承诺实时模型文字逐字一致，而承诺主流程在无 Key、断网和失败条件下保持可用，且离线命中缓存时可回放。模型输出必须携带来源标记，用户不会把规则结果误认为实时模型结论。")

h2("3.4　出版证据链与外部服务约束")
table(
    ["阶段", "接受条件", "失败或冲突策略"],
    [
        ["OpenAlex 主检索", "返回正式论文元数据、Work ID、OA 与引用信息", "离线仅读快照；网络失败不写成功快照"],
        ["arXiv 补充", "解析预印本并按规范化标题与正式论文去重", "仅预印本状态不升级为正式发表"],
        ["Crossref 核验", "唯一精确标题，类型为 journal-article 或 proceedings-article", "歧义、类型不支持或无候选不写出版信息"],
        ["OpenAlex 标题核验", "规范化标题完全一致才可写入 venue 与引用信息", "相似标题不猜测"],
        ["LetPub 指标", "期刊且 Crossref ISSN 与匹配行 ISSN 完全一致", "无 ISSN、未命中、会议或解析失败均不填猜测值"],
        ["WoS RIS", "本地导入，DOI 一对一优先，标题完全一致兜底", "多候选标记冲突；原始 RIS 不入库"],
    ],
    [2.6, 7.4, 6.6],
)
caption("表 3-3　论文来源与指标证据链")

h2("3.5　WoS 的最小权限架构")
para("普通网页登录不等于 API 授权，因此系统不接管 WoS 账号、密码、Cookie 或浏览器会话，也不爬取 WoS 页面。用户在合法机构会话中主动导出 RIS 后，本地上传接口只保留 SHA-256、导入时间、Accession Number、数据库、分类、来源、出版年、导出时被引和匹配方式等最小字段。原始 RIS 不写入数据库、仓库或导出文件。")
lead("RIS 的 SC 或 SI 分类字段不等同 SCIE/SSCI 等索引。系统只展示导入字段，不据此推断收录状态。")

h1("4　可复现性论证：还原、回放与重建")
h2("4.1　三种互补的复现口径")
para("“能启动”不能单独证明可复现。本项目将可复现性分为还原、回放和重建：还原验证新环境可运行；回放验证固定数据与缓存条件下的关键行为；重建验证他人能依据过程材料理解并重做模块。三者分别对应交付、结果和过程，不能互相替代。")
table(
    ["口径", "固定内容", "可检查结果", "主要材料"],
    [
        ["还原 Restore", "lockfile、.env.example、种子、脚本", "安装、灌种子、启动和基础页面可用", "README、scripts/seed.mjs"],
        ["回放 Replay", "种子论文、抓取快照、模型缓存、确定性算法", "离线无外网访问，缓存或规则结果可解释", "lib/llm.ts、fetch_snapshots"],
        ["重建 Rebuild", "合同、切片、Prompt 索引、Git 历史与验收", "按模块重做等价接口与断言", "replay、prompts、evidence"],
    ],
    [2.5, 5.1, 4.9, 4.1],
)
caption("表 4-1　三种复现口径")

h2("4.2　固定输入和确定性机制")
table(
    ["机制", "实现", "可复核位置"],
    [
        ["依赖锁", "npm ci 按 package-lock.json 安装", "package-lock.json、README"],
        ["样例锁", "固定论文数据随仓库提交，seed 脚本可重复运行", "seed/papers.json、scripts/seed.mjs"],
        ["快照锁", "抓取结果以查询哈希记录；离线读取本地快照", "fetch_snapshots、抓取接口"],
        ["模型锁", "调用以 prompt hash 和模型信息缓存；回放先查缓存", "llm_calls、lib/llm.ts"],
        ["规则锁", "无 Key 或失败时采用确定性领域词规则", "lib/llm.ts"],
        ["状态锁", "折半按 id 固定分组，决策记录可重建", "lib/halving.ts、decisions"],
        ["证据锁", "导出保留最小出版、指标、OA、WoS 和链接字段", "app/api/export/route.ts"],
    ],
    [2.2, 8.1, 6.3],
)
caption("表 4-2　复现锁与审计位置")

h2("4.3　10 分钟极速复现路径")
para("Node.js 24.15 或更新版本与 npm 10 或更新版本是前置条件。应用使用 node:sqlite，不依赖额外原生数据库编译；没有模型或 OpenAlex Key 仍可用离线固定数据和规则降级完成主流程。")
code("""
git clone https://github.com/Halifax1428/vibe-coding-halifax.git haizhou
cd haizhou
Copy-Item .env.example .env
npm ci
npm run seed
npm run dev
""")
table(
    ["检查项", "预期现象", "判定意义"],
    [
        ["首页", "可看到系统名称、模式切换与统计区域", "页面壳与本地数据可用"],
        ["论文页", "离线模式下外部操作按钮禁用", "离线不偷发外部请求"],
        ["折半页", "选择、撤销、重置后轮次和剩余数正确", "状态机可重建"],
        ["知识库", "选中已入库论文可导出 JSON 与 Markdown", "数据离开页面后仍保留审计字段"],
        ["详情页", "展示来源状态、核对入口与 WoS 最小证据", "证据链可解释"],
    ],
    [2.3, 8.0, 6.3],
)
caption("表 4-3　基础复现验收")

h2("4.4　真实验证证据与边界")
para("截至 2026 年 12 月 18 日，仓库记录了类型检查、ESLint、生产构建和 diff 格式检查均通过；隔离库中验证了来源失败统计、知识库 JSON/Markdown 导出、WoS RIS DOI/标题关联与重复文件拦截。随后完成浏览器人工验收：离线按钮禁用、实时来源核验防重复、WoS 首次导入和重复导入提示、详情 WoS 展示、JSON 与 Markdown 下载均通过。")
table(
    ["验证类别", "已记录证据", "不应外推的结论"],
    [
        ["静态与构建", "typecheck、lint、build、diff-check 通过", "不等于所有浏览器交互和第三方服务永久稳定"],
        ["离线行为", "缓存命中、无缓存规则降级、禁用外部按钮", "不等于实时外部服务可用"],
        ["证据导出", "JSON schemaVersion 2.0、Markdown 与四个核对链接", "不等于第三方链接长期不变"],
        ["WoS 本地导入", "DOI 优先、标题兜底、重复文件 409、最小字段保存", "不等于覆盖全部 WoS 记录或拥有 WoS API 权限"],
    ],
    [2.7, 7.7, 6.2],
)
caption("表 4-4　验证事实与结论边界")

h2("4.5　演进链如何可复核")
para("Git 历史共有 79 个提交，近期提交按功能与验证拆分，例如 OpenAlex 主检索、论文证据筛选、WoS RIS 本地导入、可审计导出、质量门禁和人工验收记录。Prompt 索引记录目标、上下文、产出和决策；精选原始对话快照补足至少三条“需求 - 修改 - Bug 排查 - 验收”链路。")
table(
    ["材料", "内容", "回答的问题"],
    [
        ["Git log", "细粒度提交和变更差异", "功能按什么顺序落地，哪些文件被改动"],
        ["prompts/log.md", "Prompt 目标、上下文、产出和决策索引", "人如何表达并调整意图"],
        ["replay/", "模块合同、步骤、验证与踩坑", "如何在不读源码时按模块重建"],
        ["evidence/对话快照", "折半、LLM、Next 构建问题的原始链路", "真实交互是否包含修复过程"],
        ["项目中控", "当前决策、已知问题、人工验收结果", "当前版本的能力边界是什么"],
    ],
    [3.1, 6.9, 6.6],
)
caption("表 4-5　演进证据地图")

h1("5　工程质量、安全边界与局限")
h2("5.1　输入、异步和失败处理")
table(
    ["风险点", "工程约束", "用户可见行为"],
    [
        ["外部服务失败", "失败不写成功快照；可重试；模型走规则降级", "显示失败或降级原因，主流程可继续"],
        ["重复请求", "抓取与核验批次受上限控制；按钮 loading 时禁用", "不产生无限请求或重复提交"],
        ["过期响应", "折半 AI 归纳用请求序号丢弃旧结果", "切换模式或推进轮次后不展示旧摘要"],
        ["来源歧义", "只接受精确匹配；双源冲突不自动选边", "明确标记待人工核对"],
        ["RIS 文件", "限制上传大小，按哈希识别重复文件，仅持久化最小字段", "重复导入有提示，原始文件不保存"],
    ],
    [2.7, 7.3, 6.6],
)
caption("表 5-1　鲁棒性处理")

h2("5.2　安全与隐私边界")
bullets([
    "密钥只从本机 .env 读取；仓库仅提供 .env.example，提交与录屏前单独扫描敏感信息。",
    "真实本地数据库、原始 RIS、账号、Cookie 和密钥不进入公开仓库或导出文件。",
    "WoS 只支持用户主动导出的本地 RIS；系统不接管登录，也不使用未授权 API。",
    "LetPub 是第三方展示数据，不等同 Clarivate 官方认证；页面与导出保留人工核对入口。",
    "离线模式禁止外部检索、来源补全和指标抓取，但可以展示或导入本地 WoS 证据。",
])

h2("5.3　当前局限")
table(
    ["限制", "原因与处理方式"],
    [
        ["单用户本地工具", "当前没有账号、协作和权限系统，避免在核心研究筛选闭环外扩大范围。"],
        ["实时源依赖网络", "OpenAlex、Crossref、LetPub、arXiv 和模型服务可能超时或限流；离线提供固定数据、快照和规则路径。"],
        ["第三方指标覆盖有限", "LetPub 页面结构、公开访问和期刊覆盖可能变化；不精确匹配时仅保留核对入口。"],
        ["WoS 覆盖由导入决定", "未关联只代表当前本地未导入可严格匹配的记录，不是质量结论。"],
        ["模型文本不逐字固定", "实时调用可能变化；完全一致的演示与复核使用 replay 缓存或确定性规则。"],
    ],
    [3.4, 13.2],
)
caption("表 5-2　已知局限与诚实表达")

h2("5.4　结论")
para("海洲的重点不是让 AI 无边界地生成更多代码，而是让人可以持续控制 AI 的生成过程，并用可审计的架构和可复核的证据证明结果。意图控制通过合同、上下文分层、验收和停止线实现；架构控制通过单向分层、唯一模型入口、确定性状态机和最小权限数据链实现；可复现性通过固定输入、缓存回放、规则降级、细粒度提交、过程证据和人工验收共同支撑。")

h1("附录 A　关键接口与模块职责")
table(
    ["路径或模块", "职责", "关键约束"],
    [
        ["/api/fetch-papers", "OpenAlex 正式论文抓取", "实时写快照；离线只读快照；规范化标题去重"],
        ["/api/fetch-arxiv", "arXiv 预印本补充", "正确编码查询；仅作为预印本补充"],
        ["/api/enrich", "Crossref/OpenAlex/LetPub 来源与指标核验", "精确匹配；失败可重试；期刊会议规则分离"],
        ["/api/score、/api/chat", "相关性评分与助手控制", "统一经过 lib/llm.ts；来源可见"],
        ["/api/halving", "折半状态机与 AI 半区归纳", "确定性分组；过期响应不覆盖"],
        ["/api/wos/import", "WoS RIS 本地证据导入", "DOI 优先；原始 RIS 不保存"],
        ["/api/export", "JSON/Markdown 可审计阅读清单", "不导出密钥或原始 RIS"],
        ["lib/publication-evidence.ts", "统一推导论文证据状态", "期刊、会议、预印本、冲突和 WoS 规则集中处理"],
        ["lib/llm.ts", "唯一 LLM 入口", "实时、回放、缓存、超时、解析和规则降级统一管理"],
        ["lib/wos.ts", "RIS 解析、DOI 标准化、WoS 检索链接", "只解析最小字段；不推断收录索引"],
    ],
    [3.7, 6.1, 6.8],
)
caption("表 A-1　关键接口与领域模块")

h1("附录 B　证据地图与人工验收")
table(
    ["要证明的事项", "仓库证据", "人工验收要点"],
    [
        ["Prompt 与 AI 修复过程真实", "prompts/log.md；evidence/对话快照三条链", "检查目标、修改、错误和验证顺序"],
        ["离线不访问外部服务", "useMode、接口模式守卫、项目中控记录", "离线后确认抓取/核验按钮禁用"],
        ["来源核验不猜测", "publication-evidence、enrich、详情状态", "检查冲突、待核验、会议与期刊是否区分"],
        ["WoS 最小权限导入", "wos 模块、导入路由、项目中控记录", "首次导入、重复拦截、详情证据、WoS 链接"],
        ["导出可审计", "export 路由、知识库页面、项目中控记录", "检查字段、链接和敏感信息缺失"],
        ["生产构建正确", "Git 提交、构建记录、Next 16 本地文档", "串行运行 typecheck、lint、build、diff-check"],
    ],
    [3.3, 6.3, 7.0],
)
caption("表 B-1　证据与人工验收对应")

h1("附录 C　提交前检查清单")
bullets([
    "文档与当前功能一致：OpenAlex 主检索、arXiv 补充、双源核验、LetPub 展示、WoS RIS 本地证据、离线/实时边界。",
    "README、技术文档、演示脚本只使用当前已验证事实；所有未保证项按局限说明。",
    "演示录屏展示至少三条完整 Prompt 链中的一条，保留 AI 修改建议与修复过程，不补造对话。",
    "公开仓库扫描 .env、密钥、真实数据库、RIS 原件、Cookie、账号和录屏画面中的敏感内容。",
    "串行执行 npm run typecheck、npm run lint、npm run build、git diff --check；记录真实输出。",
    "确认 git status 不含意外文件；预存未跟踪 NUL 不读取、不删除、不提交。",
])

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(12)
font(p.add_run("- 文档完 -"), SERIF, 9.5, color="888888")

page_number(section.footer.paragraphs[0])
doc.core_properties.title = "海洲 技术文档"
doc.core_properties.author = "海洲项目组"
doc.core_properties.subject = "意图控制策略、架构设计与可复现性论证"
doc.save("docs/海洲-技术文档.docx")
print("saved docs/海洲-技术文档.docx")
