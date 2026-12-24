---
name: relay-start
description: 在 DevRelay 项目启动新功能、Bug 修复或重构，整理需求并提交计划等待批准。普通问答、继续已有任务和收尾不使用此技能。
---

# 启动新任务

完成第 3 步后先查证据。用户明确要求讨论、范围不清或需要决定产品取舍时，转 `../relay-brainstorm/SKILL.md` 第 2 步，由它负责收敛并交回第 5 步，本轮不要并行继续。第 4 步若发现未决问题也按此处理。简单明确的需求直接执行第 4、5 步。

按根目录 `AGENTS.md` 的命令约定执行，先读 `.devrelay/workflow.md` 第 4、5、11 节。主会话负责写入文档。

1. 执行 `task current`。有活动任务时展示 ID、标题和状态；若需求属于它，转 `relay-continue`。若是另一项工作，先等用户明确同意新建并切换，获准后才给下一步添加 `--switch`。
2. 按风险选择 simple、normal 或 complex，执行 `task create "简短标题" --complexity normal`，替换示例参数，将标题安全转义为单个参数。用返回的 ID 定位目录。恢复已有 planning 任务时直接从下一步开始。
3. 按工作流第 5.2 节先读取规范索引，选择与改动相关的规范，写入 `context.json`。用 `task context implement` 和 `task context check` 预览清单，向用户说明选用的规范。空白规范不产生要求，规范冲突先停下澄清。
4. 保留已有内容，参考 `.devrelay/templates/` 补全 `prd.md` 和 `implement.md`，写入原始需求。简单任务可由主会话规划，其余交 `relay-plan`。需要源码证据时派 `relay-research`；涉及跨模块、接口或兼容性风险时派 `relay-architect`。分别保存 `research.md`、`design.md`，再让 Plan 合并结论。遇到影响验收的未决问题，保持 planning 并询问用户。检查每条 AC 有对应 T 步骤、允许修改范围与验证方式，不能只留下模板占位符。
5. 仅当 `planning` 且阻塞问题已清空、文档已齐全，执行一次 `task submit`。展示任务 ID、计划版本、目标、范围与非目标、关键决策、风险与延期项、AC、步骤及文档位置。问“是否批准这个版本并开始实施？”然后停止。不得自行批准、实施或修改业务代码。用户回复后按 `relay-continue` 处理。
