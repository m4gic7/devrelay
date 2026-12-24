---
name: relay-continue
description: 恢复 DevRelay 已有任务、处理计划批准或变更、继续实施、补证或返工。适用于“继续昨天的任务”等请求，不用于新建任务或单独归档。
---

# 恢复已有任务

每次委派前（包括中断恢复和返工），分别执行 `task context implement` 或 `task context check`。把对应清单随任务交接，要求角色实际读取并报告采用的规范。若引用丢失、规范发生变化或规则冲突，暂停并说明；需要调整计划时按工作流重新规划和确认。

遵守工作流第 5 至 7 节的材料格式。每次送审（含解除阻塞后的补证）之前，将本轮实施记录按版本及下一轮次追加到 `execution.md`；验收报告使用送审后的当前轮次。旧任务缺少计划摘要时，先重新规划并等待批准。

读取根目录 `AGENTS.md` 和 `.devrelay/workflow.md`，按其中的命令与交接约定操作。根据每次返回的状态选择下一步，遇到待确认问题或阻塞就停止。

1. `task current` 返回 null 时用 `task list` 列出候选，不按时间猜测。仅在用户明确指定非归档任务后执行 `task use <id>`。指针损坏或 ID 不符时停止并报告。
2. 阅读任务 PRD、实施计划、上下文、已有调研、设计、验收记录和实际工作区变更。若已提交的计划要变更，先 `task replan`，确认版本递增且批准已清除，再改计划。当前状态不允许 replan 时停止说明限制，不用旧批准继续。
3. `planning`：若 PRD 有未决问题或本轮在回答上次问题，转 `../relay-brainstorm/SKILL.md` 第 2 步，带上用户回答；否则从 `../relay-start/SKILL.md` 第 3 步起补齐材料。两种路径都复用当前任务。`pending_approval`：展示当前计划及版本。“继续”、回答澄清问题或仅同意建任务都不是批准。仅当用户明确批准展示过且未变更的版本时，记录批准依据并执行 `task approve`，否则停下等待。
4. `approved`、`implementing`、`failed`：核对 approval.approved、批准时间、revision 与 planRevision、批准材料和当前范围。材料不全或不一致就暂停。首次实施前记录基线（含原有未提交及未跟踪文件）；恢复时核对已完成步骤。failed 仅修失败项，按 `check.md` 历史统计自动返工，达到两轮就停下报告。仅 approved 或 failed 执行 `task start`。
5. 在 implementing 下委派 `relay-implement`，交给它批准版本、任务目录、剩余 T/AC、允许修改范围、相关规范和验证命令。主会话把基线、修改文件、命令结果和未验证项追加到任务目录的 `execution.md`，不改批准的计划。实施未完成不送审；完成后 `task review`。
6. `blocked`：缺少的证据补齐后才执行 `task review`。`reviewing`：不重复进入验收，委派独立的 `relay-check` 读取批准材料、实际 diff、基线和测试记录。按模板将本轮版本、轮次、各 AC 的证据、未验证项及结论追加到 `check.md`，保留历史。全部通过才用 `task pass`，有明确缺陷用 `task fail`，关键证据不足或无法独立验收用 `task block` 并停下说明。不能用上一轮报告代替本轮结论。
7. `passed` 转 `relay-finish`。`completed` 只总结，明确要求归档时转 `relay-finish`。`archived` 只读。暂停时说明任务 ID、状态、已完成事项和下一步。
