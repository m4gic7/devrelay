# DevRelay

DevRelay 是面向 Codex 的轻量级开发工作流工具，设计灵感来自 [Trellis](https://github.com/mindfold-ai/Trellis)。它用 Markdown 保存需求、实施计划和验收证据，用本地 JSON 记录进度。换一个会话，也能从上次停下的步骤继续。

**开发中 · 仅适配 Codex**　目前可在本仓库体验 CLI 和项目级 Skills。独立安装器尚未发布。

## 开发计划

### 已实现

- [x] TypeScript CLI、Zod 数据校验、文件存储和单文件构建
- [x] 任务创建、列表、切换、批准、返工、重新规划与归档
- [x] 五个 Codex 角色及需求、调研、设计、实施、验收模板
- [x] 启动、恢复、收尾三个 Skill，已验证本机 Codex 能发现并启用
- [x] 项目状态、状态机和任务服务自动化测试
- [x] 创建任务切换保护、计划摘要校验与逐项验收证据检查

### 下一阶段

- [ ] 实现 `devrelay init`，支持向已有项目安装、处理文件冲突及重复安装
- [ ] 完善项目规范索引和按角色加载上下文
- [ ] 在独立项目中用 Codex 跑通五个角色协作、跨会话恢复、返工与归档
- [ ] 补齐安装与异常恢复测试，发布首个可安装版本

### 后续探索

- [ ] 本地 Web 任务看板、审批和验收记录查看

详细步骤和验收场景见 [实现计划](IMPLEMENTATION_PLAN.md)。

## 快速开始

需要 Node.js 22.12 或更高版本，以及有权访问仓库的 GitHub 账号。以下命令在仓库根目录运行。

```sh
git clone https://github.com/m4gic7/devrelay.git
cd devrelay
npx --yes pnpm@10.28.2 install --frozen-lockfile
npm run check
node dist/devrelay.mjs status
```

`npm run check` 会执行类型检查、Vitest、构建和 CLI 冒烟测试。首次查询返回 `idle` 表示工作区已就绪，当前没有活动任务。

## 在 Codex 中使用

用 Codex 打开仓库根目录，可以自然语言描述需求，也可以显式调用以下技能。

| 技能 | 示例 | 行为 |
| --- | --- | --- |
| [relay-start](.agents/skills/relay-start/SKILL.md) | `$relay-start 给任务列表增加状态筛选` | 规划需求，按风险调研和设计，展示当前版本并等待批准 |
| [relay-continue](.agents/skills/relay-continue/SKILL.md) | `$relay-continue 查看上次做到哪一步` | 读取当前任务和文档。若仍在等待批准，仅展示计划 |
| [relay-finish](.agents/skills/relay-finish/SKILL.md) | `$relay-finish 总结验收结果` | 核对证据、汇总交付内容。只有明确要求时才归档 |

主会话按 [工作流](.devrelay/workflow.md) 协调 Plan、Research、Architect、Implement、Check 五个角色。计划获批后，Implement 按范围实施，Check 独立验收。失败项退回修复，缺少关键证据时暂停。

## 单独体验 CLI

下面用临时目录试建任务，避免切换本仓库的活动任务。

```sh
demo="$(mktemp -d)"
node dist/devrelay.mjs task create "增加状态筛选" --project "$demo"
node dist/devrelay.mjs task current --project "$demo"
node dist/devrelay.mjs task list --project "$demo"
node dist/devrelay.mjs task --help
```

| 操作 | `task` 子命令 |
| --- | --- |
| 创建与切换 | `create`、`list`、`current`、`use` |
| 提交与批准 | `submit`、`approve`、`replan` |
| 实施与验收 | `start`、`review`、`pass`、`fail`、`block` |
| 完成与归档 | `complete`、`archive` |

已有当前任务时，只有明确添加 `task create "新任务" --switch` 才会新建并切换。模板优先从项目 `.devrelay/templates/` 读取，缺失时使用 CLI 内置版本。任务材料保存在 `.devrelay/tasks/<id>/`，归档后保留原目录，默认不提交到 Git。

提交前按 [工作流](.devrelay/workflow.md) 填写 AC 与 T 步骤。提交后改动计划或旧任务没有摘要时，先 `task replan`，再提交并重新征求批准。送审和验收都需要当前版本、轮次的记录。CLI 检查材料一致性，不能代替用户授权或独立验收。

## 源码导航

- [项目入口](AGENTS.md) 与 [Codex 角色](.codex/agents/) 负责工作流路由和角色分工。
- [CLI](src/cli.ts) 解析命令，调用 [任务服务](src/core/task/service.ts) 和 [状态机](src/core/task/state-machine.ts)。
- [任务模型](src/core/task/schema.ts) 定义数据格式，[存储层](src/storage/) 处理磁盘读写。
- [测试](tests/) 覆盖状态查询和任务生命周期。开发时可运行 `npm test` 或 `npm run dev -- task --help`。
