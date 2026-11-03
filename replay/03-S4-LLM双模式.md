# 03 · S4 LLM 双模式打分

> 本份记录"实时/离线可切换"的实现。它是全项目最关键的架构点：回放层写错，后面每轮都要重构。

---

## ① 合同（实际口径）

```
【目标】建全项目唯一的模型入口，支持两种模式，界面上可选：
       实时（有 Key，真调模型） / 离线（断网可用，读缓存或规则分）。
【输入】.env 的 LLM_BASE_URL / LLM_API_KEY / LLM_MODEL；llm_calls 表已建。
【边界】只许新建 lib/llm.ts、lib/useMode.ts、app/api/score/、components/{ModeSwitch,ScorePanel}.tsx
       只许修改 app/page.tsx、app/paper/[id]/page.tsx
【不变量】全项目只有 lib/llm.ts 一处出现 chat/completions；密钥只从 process.env 读
【停止】直接做
```

## ② 三条路径（这是核心设计）

| 模式 | 有无 Key | 行为 | `source` |
|---|---|---|---|
| `replay` | 任意 | 只查 `llm_calls` 缓存，**零外部请求**；未命中 → 规则分并缓存 | `cache` / `heuristic` |
| `live` | 有 Key | 真调模型（temperature=0），成功即写入缓存 | `live` |
| `live` | 无 Key | **不发请求**，降级为规则分，界面提示 | `heuristic` |
| `live` | 有 Key 但调用失败 | 降级为规则分，并把失败原因带回来 | `heuristic` |

**关键取舍**：LIVE 模式下没有 Key 不是报错，是降级。理由——评委机器上没有你的 Key，报错等于零分。

## ③ 产出

| 文件 | 行数 | 职责 |
|---|---|---|
| `lib/llm.ts` | 236 | 唯一入口：prompt 组装、哈希、缓存、超时、降级 |
| `app/api/score/route.ts` | 46 | 打分接口，写回 `papers.relevance` |
| `lib/useMode.ts` | 38 | 模式存 localStorage + 跨标签同步 |
| `components/ModeSwitch.tsx` | 62 | 「实时 · 有 Key」/「离线 · 断网可用」切换 |
| `components/ScorePanel.tsx` | 108 | 打分三态 + 来源徽标 + 降级提示 |

## ④ 验证（真实输出）

```
[0] configured=false（此时 .env 未填 Key）
[1] replay 首次 → 200 relevance=76 source=heuristic
    reason: 命中领域词 facade、building、aerial，规则估计相关性 76。
    note: 离线模式且无缓存，使用规则打分
[2] replay 二次 → relevance=76 source=cache 差值=0        ← 缓存命中，完全一致
[3] live 无 Key → relevance=52 source=heuristic configured=false
    note: 未配置 LLM_API_KEY，已降级为规则打分
[5] GET / → 200 ｜ GET /paper/1 → 200

llm_calls 行数: 2
  heuristic-v1 | aedcb6c6 | {"relevance":76,...}
  heuristic-v1 | 2cf1a67e | {"relevance":52,...}

npx tsc --noEmit → EXIT 0
grep -r "chat/completions" → 只命中 lib/llm.ts:125
```

## ⑤ 踩坑

| # | 坑 | 说明 |
|---|---|---|
| 1 | 模型返回带 ```json 围栏 | `JSON.parse` 直接崩。`parseJsonLoose` 先剥围栏再截 `{...}` |
| 2 | 缓存 key 必须含 model | 换模型后旧缓存不能复用，否则分数会"穿越" |
| 3 | 没有 Key 时若直接抛错 | 评委复现当场失败。必须降级并明确标注来源 |

## ⑥ 已知未做

1. **真实 Key 未验证**：`.env` 里 `LLM_API_KEY` 仍为空，`live` 路径只测了降级分支
2. 打分结果未接入折半特征（S6 才做）
3. 流式输出未做（当前是一次性返回）
