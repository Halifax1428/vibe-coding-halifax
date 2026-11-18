# -*- coding: utf-8 -*-
'''生成《海洲 · 技术文档》DOCX。
约定：正文一律用中文引号「」，避免 ASCII 引号截断字符串；代码块用三引号包裹。
'''
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

CN = 'Microsoft YaHei'
SERIF = 'SimSun'
MONO = 'Consolas'

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)
sec.top_margin = sec.bottom_margin = Cm(2.0)
sec.left_margin = sec.right_margin = Cm(2.2)

normal = doc.styles['Normal']
normal.font.name = CN
normal.font.size = Pt(10.5)
normal.element.rPr.rFonts.set(qn('w:eastAsia'), CN)
normal.paragraph_format.line_spacing = 1.3
normal.paragraph_format.space_after = Pt(4)


def set_cn(run, font=CN):
    run.font.name = font
    run._element.rPr.rFonts.set(qn('w:eastAsia'), font)


def shade(p, color='F5F5F5'):
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement('w:shd')
    shd.set(qn('w:val'), 'clear')
    shd.set(qn('w:color'), 'auto')
    shd.set(qn('w:fill'), color)
    pPr.append(shd)


def h1(text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12)
    p.paragraph_format.space_after = Pt(6)
    r = p.add_run(text)
    r.bold = True
    r.font.size = Pt(15)
    r.font.color.rgb = RGBColor(0x1F, 0x3B, 0x63)
    set_cn(r)


def h2(text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(9)
    p.paragraph_format.space_after = Pt(3)
    r = p.add_run(text)
    r.bold = True
    r.font.size = Pt(11.5)
    r.font.color.rgb = RGBColor(0x2E, 0x4B, 0x75)
    set_cn(r)


def para(text):
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Pt(21)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    r = p.add_run(text)
    set_cn(r, SERIF)


def lead(text):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Pt(10)
    r = p.add_run(text)
    r.bold = True
    r.font.size = Pt(10.5)
    set_cn(r, SERIF)
    shade(p, 'F7F9FC')


def bullets(items):
    for it in items:
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.space_after = Pt(2)
        r = p.add_run(it)
        r.font.size = Pt(10)
        set_cn(r, SERIF)


def code(text):
    for line in text.strip('\n').split('\n'):
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Pt(12)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.1
        r = p.add_run(line if line else ' ')
        r.font.name = MONO
        r.font.size = Pt(8.5)
        r._element.rPr.rFonts.set(qn('w:eastAsia'), MONO)
        shade(p, 'F2F2F2')
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def table(headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        c = t.rows[0].cells[i]
        c.text = ''
        p = c.paragraphs[0]
        r = p.add_run(h)
        r.bold = True
        r.font.size = Pt(9)
        set_cn(r)
        shade(p, 'E8EEF7')
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ''
            p = cells[i].paragraphs[0]
            r = p.add_run(str(v))
            r.font.size = Pt(9)
            set_cn(r, SERIF)
    if widths:
        for i, w in enumerate(widths):
            for row in t.rows:
                row.cells[i].width = Cm(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def caption(text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(text)
    r.font.size = Pt(8.5)
    r.font.color.rgb = RGBColor(0x66, 0x66, 0x66)
    set_cn(r, SERIF)


# ================= 封面 =================
for _ in range(6):
    doc.add_paragraph()

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('海　洲')
r.bold = True
r.font.size = Pt(36)
r.font.color.rgb = RGBColor(0x1F, 0x3B, 0x63)
set_cn(r)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('面向细分研究方向的论文折半筛选工具')
r.font.size = Pt(14)
set_cn(r)

doc.add_paragraph()
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('技 术 文 档')
r.bold = True
r.font.size = Pt(18)
set_cn(r)

for _ in range(7):
    doc.add_paragraph()

for line in [
    '2026 第九届传智杯全国大学生数智创新与 AI 应用大赛',
    '赛道：AI创新应用挑战赛（个人赛）',
    '参赛形式：个人',
    '提交日期：2026 年 11 月 18 日',
]:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run(line)
    r.font.size = Pt(11)
    set_cn(r)

doc.add_page_break()

# ================= 目录 =================
h1('目　录')
for num, title in [
    ('1', '项目概要'),
    ('2', '意图控制策略：如何让 AI 按意图交付'),
    ('3', '架构设计：AI 生成代码如何不失控'),
    ('4', '可复现性论证'),
    ('5', '工程质量与安全'),
    ('6', '局限与后续工作'),
    ('A', '附录 A　接口清单'),
    ('B', '附录 B　验收断言'),
    ('C', '附录 C　过程文档索引'),
]:
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    r = p.add_run(num + '　' + title)
    r.font.size = Pt(11)
    set_cn(r, SERIF)

doc.add_paragraph()
p = doc.add_paragraph()
r = p.add_run('阅读提示：本文档不写使用说明，只回答三个问题——意图如何被控制、架构如何被约束、结果如何被复现。'
              '文中所有数字均取自本仓库的真实运行输出。')
r.font.size = Pt(9.5)
r.font.color.rgb = RGBColor(0x55, 0x55, 0x55)
set_cn(r, SERIF)

doc.add_page_break()

# ================= 1 概要 =================
h1('1　项目概要')

h2('1.1　一句话定位')
lead('海洲把「读不读一篇论文」从 20 次判断压缩成 3 次选择：候选池每轮砍半，三轮从 20 篇收敛到 3 篇。')
para('它面向的不是「论文太多看不完」，而是「积压太多，不知道今天从哪篇开始」。这两个问题的解法完全不同：'
     '前者需要过滤，后者需要决策。')

h2('1.2　问题定义：为什么是积压而不是过载')
para('选题初期，我们对目标方向（建筑立面图像分割）做了一次产量实测，结果直接改变了产品形态。')
table(
    ['指标', '实测值', '含义'],
    [
        ['arXiv cs.CV 每日新增', '约 240 篇', '整个视觉领域信息量巨大'],
        ['其中含 facade 的论文（近一年）', '36 篇', '细分方向约 3 篇/月，即 0.1 篇/天'],
        ['标题含 facade 的 cs.CV 论文', '13 年共 40 篇', '方向极窄，日更筛选必然空转'],
    ],
    widths=[6.0, 3.6, 7.0],
)
caption('表 1-1　目标方向的论文产量实测（2026-11-01）')
para('这组数字推翻了最初的设计。「每日 240 篇筛到 10 篇」听上去聪明，但在这个方向上每天打开只会看到 0 篇，'
     '产品价值为零。于是机制改为双池：')
table(
    ['池', '内容', '规模', '作用'],
    [
        ['inbox', '每日新增', '0–2 篇', '与现实同步'],
        ['backlog', '未读积压', '几十至上百篇', '折半筛选真正作用的池子'],
    ],
    widths=[2.6, 4.0, 3.6, 6.4],
)
caption('表 1-2　双池设计')
para('这个取舍带来两个好处：贴合真实行为（研究者真正的痛点是欠账），以及解决演示冷启动——'
     '灌入历史论文即可立即产生可交互的池子。')

h2('1.3　解法：折半筛选与 80/20')
para('每轮把候选池按确定性规则均分为两半，每半展示 3 篇代表作与这一半的共同特征，用户选择「更像这一半」，'
     '另一半淘汰。20 → 10 → 5 → 3，共 3 轮。与逐篇读摘要相比，判断次数从 N 次降到 log2N 次。'
     '这是产品唯一的创新点，也是风险最高的地方，因此在排期上被前置到第 3 天完成可用版本。')
para('筛选之外还有一条独立通道：每次推荐与画像匹配度最低的 2 篇（探索）。折半只做利用，追求效率；'
     '探索单独存在，防止信息茧房。两者互不污染——若把探索掺进折半，每一轮的选择目标都会变模糊。')

h2('1.4　交付形态与规模')
table(
    ['项', '数值', '说明'],
    [
        ['代码规模', '33 个文件 / 3675 行', 'app 2338、lib 877、components 383、scripts 77'],
        ['提交数', '46 次', 'docs 25、feat 16、fix 2、chore 3，一模块一提交'],
        ['数据库', '41 篇论文', '其中 8 篇识别到公开代码库（20%）'],
        ['页面', '6 个', '看板、列表、详情、折半、知识库、画像'],
        ['接口', '12 组', '见附录 A'],
        ['外部数据源', '3 个', 'arXiv、OpenAlex、OpenAI 兼容大模型'],
    ],
    widths=[3.2, 4.6, 9.0],
)
caption('表 1-3　交付规模')

doc.add_page_break()

# ================= 2 意图控制 =================
h1('2　意图控制策略：如何让 AI 按意图交付')

h2('2.1　核心判断：AI 只完成你写得下的那部分')
para('二十余次交互后得到一个稳定观察：AI 不会拒绝执行，它会用最省力的方式补全你没写下的部分。'
     '没写边界，它就顺手重构别的文件；没写验收，它就说已完成；没写停止线，它就自己加功能。'
     '因此意图控制不是提示词修辞问题，而是流程问题。')

h2('2.2　六行合同：把意图写成可判定的结构')
para('所有超过 50 行的改动，必须先签一份六行合同。六行各防一类事故。')
table(
    ['行', '内容', '防的事故'],
    [
        ['目标', '做完之后谁在哪里看到什么、能做什么', '猜错意图，做出漂亮但没用的东西'],
        ['输入', '文件路径、已有函数、数据结构、报错原文', '改错地方，动了无关文件'],
        ['边界', '只许改哪些文件，其余只读', '越权修改，顺手优化业务逻辑'],
        ['不变量', '不许变：接口签名、返回结构、已有行为', '重构时把行为一起改了'],
        ['验收', '三条能失败的判断 + 我怎么验证', '声称完成，实际跑不通'],
        ['停止', '先给计划等确认，或直接做；做完只报告', '甩出 500 行，无法审查'],
    ],
    widths=[2.0, 7.4, 7.4],
)
caption('表 2-1　六行合同结构')
para('判断合同好坏只有一个标准：交给一个没参与项目的人看，他能不能判断你做完了没有。不能，就是没写完。')
para('以下是实际使用过的验收条款：')
code('''
1) /papers 的条目数 = /api/papers 的 count（当前 20）
2) 点任一条进入 /paper/[id]，URL 带真实 id，摘要长度 > 200 字符
3) 刷新 /paper/[id] 仍能打开（不是只靠内存态）
4) npx tsc --noEmit 退出码 0
''')

h2('2.3　切片：一次对话装不下两件事')
para('一个切片必须同时满足三条：一次能读完的 diff（不超过 150 行）、一条能单独演示的行为、'
     '一句能说清的验收。任一不满足，说明还没切好。')
para('顺序上有一条硬规则：先定数据形状，再做最小闭环，最后才是打磨。因为 schema 是所有层的地基，'
     '它一改，渲染、校验、统计都要跟着改——这类改动最容易让项目失控。本项目 11 个切片即按此排序，'
     '其中交互风险最高的折半筛选被前置到第 3 天。')

h2('2.4　记录与提交绑定：让过程本身成为证据')
para('每次交互用一条命令记录，自动带上时间戳与当时的 git 版本，生成 P 编号；提交信息强制为'
     '「类型: 描述 [P-编号]」，由脚本校验，不合规直接拒绝。这样每条提交都能反向指回一次具体的意图表达。')
table(
    ['日期', '记录区间', '内容'],
    [
        ['10-30', 'P-000 ~ P-001', '初始化仓库、复现规范'],
        ['11-01', 'P-002 ~ P-007', '选题三次收敛、评分权重重构、Next 16 速查'],
        ['11-03', 'P-008 ~ P-018', '切片重排、S1~S10 主流程实现'],
        ['11-09', 'P-019 ~ P-023', '真实 Key 接通、界面改版、构建期静态化修复'],
    ],
    widths=[2.6, 4.4, 9.8],
)
caption('表 2-2　交互记录与提交的对应关系')

h2('2.5　四个真实的意图漂移案例')
para('以下四例均来自本项目，保留在过程文档中——它们比成功案例更能说明控制机制的作用。')

p = doc.add_paragraph()
r = p.add_run('案例一：选题被推翻三次。')
r.bold = True
set_cn(r, SERIF)
para('初版为「一句话生成表单」，在排期与权重评估后发现痛点频率低、工程量偏大；随后用户提出'
     '「工作计划加番茄钟」，该方案在「没有 AI 是否也成立」这一筛选中被否决——AI 成了装饰品；'
     '最终收敛到「论文折半筛选」，因为它同时满足：真实自用、AI 必需、数据可公开获取、结构化程度高。'
     '三次推翻消耗约 1 天，但避免了在错误方向上投入 15 天。')

p = doc.add_paragraph()
r = p.add_run('案例二：供应商与模型名错配。')
r.bold = True
set_cn(r, SERIF)
para('用户提供的是硅基流动的 Key，配置里却沿用官方地址，模型名又是硅基流动格式，调用返回 401。'
     '排查中发现两家的模型列表接口都不严格校验权限，无法用于判定归属，最终靠一次真实的对话调用才定位。'
     '教训固化为规则：地址与模型名必须同源，且必须用真实调用验证。')

p = doc.add_paragraph()
r = p.add_run('案例三：404 与流式渲染的冲突。')
r.bold = True
set_cn(r, SERIF)
para('为了让不存在的论文返回真正的 404，去掉了 Suspense 包裹；代价是框架报出阻塞路由告警。'
     '最终采用官方的第三种方案：显式声明该路由有意阻塞。这说明改对往往不是二选一，'
     '而要先把问题查清再选。')

p = doc.add_paragraph()
r = p.add_run('案例四：构建期静态化，最危险的一次。')
r.bold = True
set_cn(r, SERIF)
para('开发模式下一切正常，直到跑了一次生产构建，路由表显示论文列表接口被标记为静态。'
     '原因是内置的同步数据库驱动，构建期查询会静默完成，框架据此认为该接口可预渲染。'
     '后果是生产环境数据永远停留在构建那一刻，且不会报错。修法是在查询前显式声明请求期执行。'
     '此类问题只在构建期暴露，因此本项目把构建通过列为强制门禁。')

h2('2.6　把 AI 不可用设计成正常路径')
para('评委机器上没有作者的 API Key，这是必然事件。若此时页面报错，等于零分。'
     '因此模型调用被设计成三条路径，任何一条失败都不影响主流程。')
table(
    ['模式', '有 Key', '行为', '界面标记'],
    [
        ['实时', '是', '调用模型（temperature=0），成功即写缓存', '模型实时返回'],
        ['实时', '否', '不报错，降级为规则打分并落缓存', '规则打分（降级）'],
        ['离线', '任意', '只查缓存，零外部请求；未命中用规则分', '命中缓存（可回放）'],
    ],
    widths=[2.4, 2.2, 8.0, 4.2],
)
caption('表 2-3　模型调用的三条路径')
para('规则打分本身是确定性的（领域词加权），因此没有 Key 这条路径的产出同样可复现——'
     '这是把降级当成一等公民、而不是兜底补丁的直接收益。')

doc.add_page_break()

# ================= 3 架构 =================
h1('3　架构设计：AI 生成代码如何不失控')

h2('3.1　分层与数据流')
para('系统分为四层，依赖方向严格单向，任一层的实现变更不会穿透到相邻层之外。')
code('''
浏览器
  ├─ 页面层（6 个页面，多为客户端组件，负责三态与交互）
  ├─ 接口层（12 组 Route Handler，负责校验与编排）
  ├─ 领域层（折半分组、画像推导、模型调用、外部抓取）
  └─ 存储层（node:sqlite 单例，5 张表）
        ↑ 外部：arXiv / OpenAlex / OpenAI 兼容模型（仅实时模式）
''')
para('这条链路的关键是唯一入口原则：模型调用只在一处，数据库连接只在一处。'
     '任何新功能都必须经过这两个入口，否则回放与迁移都会失效。')

h2('3.2　数据模型')
table(
    ['表', '关键列', '作用'],
    [
        ['papers', 'arxiv_id 唯一、title、abstract、status、venue、cited_by、has_code、code_url', '论文主表与状态机'],
        ['llm_calls', 'prompt_hash 唯一、model、request、response', '模型调用缓存，支撑回放'],
        ['fetch_snapshots', 'source、query_hash、response', '抓取快照，支撑离线'],
        ['decisions', 'round、chosen、eliminated', '折半决策，支撑撤销与画像推导'],
        ['settings', 'topic、query、prefer_code', '检索方向，界面可改'],
    ],
    widths=[3.0, 8.4, 5.6],
)
caption('表 3-1　数据表设计')
para('两个细节值得说明。其一，论文表以 arxiv_id 为唯一键，并用冲突时仅更新派生字段的写法，'
     '从而做到给老数据补代码链接而不丢失阅读状态。其二，取数据库连接时幂等执行建表并跑一次轻量迁移'
     '（检查列是否存在、缺则新增），因此旧库文件也能直升，不必清库重灌。')

h2('3.3　唯一模型入口与回放层')
para('全项目只有一个文件出现模型接口路径，这一点由验收条款强制：全局检索该路径只允许命中一处。'
     '该文件内做三件事——组装提示词、查缓存、降级。')
para('缓存键为模型名与提示词的哈希，命中即直接返回，不计费、不联网、结果完全一致。'
     '这一设计同时满足三个目标：确定性、提示词链留档、演示省成本。')

h2('3.4　双模式：离线不是降级，是证据')
para('离线时物理上抓不到新论文，因此不做离线也能检索的假承诺，而是显式区分两种模式，'
     '并在界面上标注当前模式与快照日期。')
table(
    ['模式', '外部请求', '数据来源', '界面'],
    [
        ['实时 LIVE', '全部实调', '实时', '无标记'],
        ['离线 REPLAY', '零请求', '本地快照、调用缓存、规则分', '角标「离线快照」'],
    ],
    widths=[3.0, 3.6, 7.4, 2.8],
)
caption('表 3-2　双模式定义')
para('演示顺序也因此确定：先用实时模式证明它活着，再用离线模式证明它可复现，顺序不可颠倒。')

h2('3.5　五道约束：让 AI 生成的代码不失控')
table(
    ['序', '约束', '实现方式', '破了会怎样'],
    [
        ['1', '类型护栏', '严格模式 + 类型检查作为验收项', '字段名改错会立刻暴露'],
        ['2', '边界白名单', '合同列明只许新建或修改的文件', '越权修改在 diff 中现形'],
        ['3', '不变量清单', '接口签名、返回结构、表结构不得改', '行为被悄悄改变'],
        ['4', '验收命令', '每条验收都可在终端执行', '无法区分完成与看起来完成'],
        ['5', '构建门禁', '构建必须通过且路由表符合预期', '生产环境数据冻结'],
    ],
    widths=[0.9, 2.6, 8.2, 5.3],
)
caption('表 3-3　五道约束')
para('第 5 道最容易被忽略：开发服务器通过并不代表可以交付。本项目因此把构建成功与路由表正确'
     '写进交付清单，并在最终自检中执行。')

h2('3.6　三个关键取舍')
table(
    ['取舍', '选择', '代价', '理由'],
    [
        ['存储', 'Node 内置 SQLite', '无法部署到无持久磁盘的平台', '零依赖、无原生编译，评委机器不会编译失败'],
        ['分组', '按 id 奇偶交错', '分组不具语义最优性', '随机分组会让复现失效，确定性优先'],
        ['用户', '单用户无鉴权', '不具备多租户能力', '范围收敛，时间投在可复现上'],
    ],
    widths=[2.0, 4.0, 4.6, 6.0],
)
caption('表 3-4　关键取舍')

doc.add_page_break()

# ================= 4 可复现 =================
h1('4　可复现性论证')

h2('4.1　把复现拆成三件事')
para('能跑不等于可复现。本项目把复现拆成三个可独立验证的口径，分别对应不同的承诺。')
table(
    ['口径', '做什么', '证明什么', '验证方式'],
    [
        ['还原', '取代码、装依赖、启动', '交付物可用', '三条命令，实测 42 秒'],
        ['重建', '只看过程文档，不看源码重写', '过程可复刻', '按过程记录逐步重建并跑验收'],
        ['回放', '断网运行，读快照与缓存', '结果确定', '同一输入重跑，输出一致'],
    ],
    widths=[1.8, 6.0, 3.4, 5.8],
)
caption('表 4-1　三种复现口径')

h2('4.2　确定性由四道锁保证')
table(
    ['锁', '机制', '位置'],
    [
        ['数据锁', '论文快照随仓库提交，克隆即有数据', 'seed/papers.json'],
        ['抓取锁', '原始返回存快照表，离线从快照解析', '抓取接口'],
        ['模型锁', '调用按哈希落库，离线命中缓存直接返回', '模型入口'],
        ['规则锁', '无 Key 时用确定性规则打分', '模型入口'],
    ],
    widths=[2.2, 9.4, 5.4],
)
caption('表 4-2　确定性的四道锁')
para('此外还有两处工程层面的确定性：折半分组按 id 奇偶交错（不用随机数），种子写入使用冲突即更新'
     '（跑多少次结果一致）。')

h2('4.3　实测：从零到可用 42 秒')
para('上述流程不是纸面推演。2026-11-09，在完全隔离的空目录中按 README 逐条执行，记录如下。')
table(
    ['步骤', '命令', '真实输出', '耗时'],
    [
        ['取代码', 'git clone', '82 个文件，无环境文件与依赖目录', '0.7s'],
        ['装依赖', 'npm ci', 'added 363 packages', '38.7s'],
        ['配置', '复制模板', 'Key 留空', '<0.1s'],
        ['灌种子', 'npm run seed', '本次新增 20 条，合计 20 条', '0.7s'],
        ['启动', 'npm run dev', 'Ready in 394ms', '0.4s'],
        ['首屏', 'GET /', '200 in 772ms', '0.8s'],
        ['合计', '—', '—', '约 42 秒'],
    ],
    widths=[2.0, 4.0, 7.6, 2.2],
)
caption('表 4-3　还原实测（Windows 11、Node 24.15、npm 11.12，缓存已热）')
para('克隆后无需任何人工操作即可验证服务正常：')
code('''
/api/papers    200  count=20  mode=replay
/api/dashboard 200  todayNew=20  backlog=20  kept=0
/api/profile   200  tags=0  origin=derived
页面 / /papers /halving /knowledge /profile 全部 200
''')
para('四个细节值得注意：模式默认为离线（无 Key 不报错）；条数为 20（种子随仓库提交，无需联网）；'
     '今日新增为 20（数据自洽）；画像标签为 0（新环境无决策历史，进入冷启动引导，这是正确行为）。')

h2('4.4　提交粒度与过程记录')
para('46 次提交中，文档 25 次、功能 16 次、修复 2 次、杂项 3 次，时间跨度 10 月 30 日至 11 月 9 日。'
     '提交信息全部带记录编号，可反向索引到具体的一次交互。')
table(
    ['过程材料', '内容', '支撑的评分点'],
    [
        ['过程记录 01~08', '每个模块的合同、执行顺序、产出、真实验证输出、踩坑', '过程可复现'],
        ['交互记录', '每次交互的目标、上下文、产出、决策', '意图控制'],
        ['指挥手册', '六行合同、元指令、返工纪律', '意图控制'],
        ['可复现架构', '双模式、回放层、演进脚本规范', '可复现'],
        ['复现保真度', '四条保真杠杆与等价判据', '可复现'],
        ['复现手册', '三种口径、验收断言、已知差异', '可复现'],
        ['从零搭建手册', '空环境逐步重建的提示词与自检点', '过程可复刻'],
    ],
    widths=[4.0, 8.8, 4.2],
)
caption('表 4-4　过程材料与评分点的对应')

h2('4.5　已知差异与失败模式')
para('如实列出不保证项，比声称完全可复现更可信。')
table(
    ['项', '状态', '说明'],
    [
        ['视觉还原', '不保证', '重建界面不会逐像素一致，已锁定的只有文案与配色规则'],
        ['跨平台', '仅 Windows 实测', '其他系统未验证，但无平台相关代码'],
        ['冷缓存耗时', '未测', '本机依赖缓存已热，未做清缓存的破坏性测试'],
        ['缺失 id 的状态码', '不严谨', '开发模式 404，生产模式 200，页面仍显示未找到'],
        ['代码库识别', '覆盖率有限', '只识别摘要与附注中的三个代码托管域名'],
        ['引用数来源', '受限', '学术搜索站无公开接口，引用数来自开放学术图谱'],
    ],
    widths=[3.2, 3.6, 10.2],
)
caption('表 4-5　已知差异')
para('与之配套的是失败模式清单（附录 B），把复现可能怎么失败提前写清，'
     '让复现者遇到问题时能自查，而不是卡住。')

doc.add_page_break()

# ================= 5 工程质量 =================
h1('5　工程质量与安全')

h2('5.1　类型与构建门禁')
para('严格类型是 AI 协作场景下性价比最高的护栏：改错字段名、漏传参数、误用同步与异步接口，'
     '都会在类型检查阶段暴露，而不是等到运行时。本项目将类型检查与构建通过一起列为交付门禁。')

h2('5.2　输入校验与安全')
table(
    ['输入点', '风险', '措施'],
    [
        ['检索查询串', '拼入地址造成注入', '白名单字符并限长'],
        ['论文编号', '非法路径参数', '整数校验，非法返回 404'],
        ['状态值', '任意字符串写入', '枚举校验，非法返回 400'],
        ['导出列表', '空选产生空文件', '空数组返回 400'],
        ['模型返回', '非法 JSON 导致崩溃', '剥离围栏、解析兜底、重试一次、再降级'],
    ],
    widths=[3.0, 4.6, 9.4],
)
caption('表 5-1　输入校验清单')

h2('5.3　密钥与配置')
para('密钥仅从环境变量读取，环境文件纳入忽略规则，仓库内只保留模板。需要注意：忽略规则中的'
     '通配写法会连带忽略模板文件，因此必须显式放行——这个细节若遗漏，评委克隆后将没有任何配置参考。')

h2('5.4　错误处理约定')
para('接口层遵循统一约定：客户端错误返回 400 并给出可读原因，资源不存在返回 404，'
     '外部依赖失败返回 502 并附带降级说明，不向用户抛出 500 堆栈。页面层统一具备加载、成功、'
     '失败三态，失败态可重试。')

h2('5.5　可观测性')
para('模型调用、抓取快照、状态变更、折半决策四类事件全部落库，因此任何一次演示都可事后复盘：'
     '某篇论文何时入库、被谁决定、耗了多少 token、当时的提示词是什么。')

doc.add_page_break()

# ================= 6 局限 =================
h1('6　局限与后续工作')
para('V1 明确不做以下事项。这不是能力不足，而是范围收敛的结果。')
bullets([
    '知识库问答：V1 只做到导出，检索问答是另一个量级的工程。',
    '多用户与权限体系：单用户场景不需要，过早引入会拖慢核心链路。',
    '定时抓取：需要常驻进程或平台定时器，演示不依赖，故列为可砍项。',
    '点云与三维方向：与选题边界冲突，明确排除。',
])
para('后续可做三件事，按投入产出排序：其一，把折半的共同特征从规则生成升级为模型归纳，提升分组质量；'
     '其二，补上知识库检索，让导出的静态知识变成可查询资产；其三，接入学术图谱补充引用与开放获取状态，'
     '改善权威性判据。')
para('最后需要诚实说明：本项目真正的难点不在代码，而在如何让 AI 稳定按意图交付。3675 行代码由 AI 生成，'
     '但每一次边界划分、每一条验收标准、每一处降级设计，都是人决定的。这也是本文档把意图控制放在'
     '架构之前的原因——架构是被约束出来的结果，不是被生成出来的产品。')

doc.add_page_break()

# ================= 附录 =================
h1('附录 A　接口清单')
table(
    ['方法', '路径', '作用', '错误码'],
    [
        ['GET', '/api/papers', '列表、状态统计、当前模式', '500'],
        ['POST', '/api/fetch-arxiv', '抓取；离线读快照', '400、502'],
        ['POST', '/api/score', '单篇相关性打分', '400、404'],
        ['POST', '/api/halving', '折半状态机', '400'],
        ['GET/PATCH', '/api/profile', '读或改画像', '400'],
        ['POST', '/api/profile/bootstrap', '冷启动生成画像', '400'],
        ['POST', '/api/enrich', '补 venue 与引用', '500'],
        ['PATCH', '/api/papers/[id]/status', '状态流转', '400、404'],
        ['POST', '/api/export', '导出 JSON 或 Markdown', '400、404'],
        ['GET', '/api/dashboard', '看板数据', '500'],
        ['POST', '/api/chat', '界面助手，白名单跳转', '400'],
        ['GET/PATCH', '/api/settings', '检索方向读写', '400'],
    ],
    widths=[2.2, 5.6, 7.0, 3.2],
)
caption('表 A-1　接口清单')

h1('附录 B　验收断言')
para('以下断言均为机器可判，可直接执行。')
table(
    ['序', '断言', '期望'],
    [
        ['1', 'GET /api/papers', '200，count 不小于 20'],
        ['2', 'GET /api/dashboard', '200，含三项统计'],
        ['3', '种子脚本连跑两次', '第二次新增 0 条'],
        ['4', '折半选择三次', '收敛，剩余不超过 3'],
        ['5', '撤销一次', '剩余数回到上一轮'],
        ['6', '状态改为已入库', '200，前后状态正确'],
        ['7', '状态改为非法值', '400 而非 500'],
        ['8', '导出空列表', '400，不产生空文件'],
        ['9', '导出单篇', '200，下载名含日期'],
        ['10', '离线打分', '命中缓存或规则，无外部请求'],
        ['11', '类型检查', '退出码 0'],
        ['12', '生产构建', '成功，且列表接口为动态而非静态'],
    ],
    widths=[0.9, 8.4, 7.5],
)
caption('表 B-1　验收断言清单')

h1('附录 C　过程文档索引')
table(
    ['文件', '内容'],
    [
        ['README.md', '复现性声明、极速复现指南、依赖清单、环境变量模板'],
        ['指挥手册', '六行合同、元指令、验收与返工纪律'],
        ['可复现架构', '双模式、模型回放层、演进脚本规范'],
        ['复现保真度', '四条保真杠杆、等价判据、重建演练法'],
        ['逐轮执行规格', '每轮的边界、验收与美化上限'],
        ['复现手册', '三种口径、重建十步、验收断言、已知差异'],
        ['从零搭建手册', '空环境逐步重建的提示词与自检点'],
        ['过程记录 01~08', '八个模块的合同、产出、验证输出与踩坑'],
    ],
    widths=[5.6, 11.2],
)
caption('表 C-1　过程文档索引')

doc.add_paragraph()
p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = p.add_run('— 文档完 —')
r.font.size = Pt(10)
r.font.color.rgb = RGBColor(0x88, 0x88, 0x88)
set_cn(r, SERIF)

footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = footer.add_run('海洲 · 技术文档　|　第 ')
run.font.size = Pt(8)
set_cn(run, SERIF)
fld = OxmlElement('w:fldSimple')
fld.set(qn('w:instr'), 'PAGE')
footer._p.append(fld)

doc.core_properties.title = '海洲 · 技术文档'
doc.core_properties.author = '个人参赛作品'
doc.save('docs/海洲-技术文档.docx')
print('saved')
