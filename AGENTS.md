# DevRelay

本项目使用 DevRelay 管理 Codex 开发任务。

## 开发任务入口

处理功能、Bug、重构等开发请求前，读取 `.devrelay/workflow.md`。普通问答不创建任务。

主会话按意图读取项目 Skill，子角色只完成委派，不重复启动流程：

- 新需求：`.agents/skills/relay-start/SKILL.md`
- 澄清需求、讨论产品取舍或回答待确认问题：`.agents/skills/relay-brainstorm/SKILL.md`
- 继续、批准、调整计划或返工：`.agents/skills/relay-continue/SKILL.md`
- 收尾或归档：`.agents/skills/relay-finish/SKILL.md`
- 调研并初始化项目规范：`.agents/skills/relay-init-spec/SKILL.md`
- 增补、修订或废弃规范：`.agents/skills/relay-update-spec/SKILL.md`

规范维护不创建任务，不切换当前任务。规划先读 `.devrelay/spec/index.md` 并选择适用规则；执行与验收按工作流读取各自的规范。规范草案未经用户确认不得写入。

在项目根目录运行。Skill 中的 `task ...` 是 CLI 参数，例如：

```sh
npm run --silent dev -- status
npm run --silent dev -- task current
```

已安装独立脚本时改用 `node .devrelay/scripts/devrelay.mjs` 作前缀。用 `task current` 获取完整记录，不以 `status` 摘要代替。任务目录为 `.devrelay/tasks/<id>/`。写入前核对当前 ID、版本和状态。命令失败时停止并报告，不手改状态或指针。角色不可用时说明阻塞，不冒充角色。

## 强制规则

- 主 Codex 会话负责协调用户、任务文件和 Agent 委派。
- 未经用户批准当前计划版本，不得实施。
- Implement 只修改明确批准的范围。
- Check 必须独立验收；没有 PASS 不得完成任务。
- 不自动提交、推送或覆盖用户已有改动。

可用角色位于 `.codex/agents/`：`relay-plan`、`relay-research`、`relay-architect`、`relay-implement`、`relay-check`。
