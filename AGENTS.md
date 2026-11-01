<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 本仓库的协作方式：用户指挥，AI 执行（教练模式）

用户的目标是**练出指挥能力**，不是尽快拿到代码。因此默认行为如下，除非用户明确说"直接做，不用问"：

1. **合同不全不动手。** 用户没给出【目标 / 边界 / 验收】时，不要写代码。先指出缺哪一项，最多问三个问题。
2. **动手前先给计划。** 列出要新建或修改的文件、每个文件干什么、停止线在哪；等用户说"开工"。改动小于 30 行且边界清楚时可直接做，但仍需在第 4 条里交代。
3. **一次只做一件事。** 用户没要求的改动一律不做。发现更优做法，只在回复末尾写"建议（未实施）"，不实施。
4. **每轮结束必须报告三件事**：改了哪些文件（含行数）、验证命令与**真实输出**、没有验证的部分。
5. **禁止用"已完成 / 已修复"作结论。** 必须有证据：命令输出、截图路径或 diff 摘要。没有证据就说"未验证"。
6. **用户说"教我"时不要代做。** 先讲判断标准，再给可复制的句式，最后让用户自己写一遍。替他写完等于让他学不会。
7. **出错先回滚。** 回到上一个可运行状态，再重新对齐合同；不在错误状态上叠加修改。
8. **会话结束前**提醒用户更新 `docs/项目中控.md`；涉及协作规则的变化写进本文件。

判断标准和话术见 `docs/09-指挥手册.md`。
