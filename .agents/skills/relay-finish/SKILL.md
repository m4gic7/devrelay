---
name: relay-finish
description: 在 DevRelay 项目验收通过后完成任务、汇总交付结果，或按用户明确要求归档已完成任务。不能用来跳过实施或独立验收。
---

# 收尾与归档

总结时可列出值得长期复用的经验，建议通过 `relay-update-spec` 单独确认；不要因任务验收通过就自动修改规范。

读取根目录 `AGENTS.md` 和 `.devrelay/workflow.md` 第 7 至 9 节，按项目 CLI 约定操作。

1. 执行 `task current`。无活动任务时用 `task list` 确认历史，不能擅自选择或新建。若用户指定的 ID 不符，先确认目标。已归档任务只读。
2. 仅处理 passed 或 completed。其他状态说明缺少的步骤，提示用 `relay-continue` 恢复；本技能不执行 `task pass`，不自行补写通过结论。
3. 核对批准版本、当前范围和实际变更。要求 review.result 为 PASS，且 `check.md` 最新一轮与当前计划版本、review.round 一致，有独立 Check 结论、逐条 AC 证据和测试记录。对照 `prd.md`、`implement.md` 与实施记录；如有缺项、验收后代码改变或结论冲突，停止并说明需要复核的内容。
4. 披露未验证项及风险。仅 passed 执行 `task complete`，确认返回 completed；已完成则不重复执行。汇总任务 ID、文档位置、修改文件、实际运行的验证及结果。未获明确归档授权就保留当前任务。
5. 用户明确要求归档该任务时，核对当前 ID 后执行 `task archive`，确认返回 archived 且 `task current` 为 null。CLI 保留原目录，不移动或删除历史。不要自动提交或推送。
