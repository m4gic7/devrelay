# DevRelay

DevRelay 是面向 Codex 的轻量级开发工作流工具，设计灵感来自 [Trellis](https://github.com/mindfold-ai/Trellis)。它用 Markdown 保存需求、实施计划和验收证据，用本地 JSON 记录进度。换一个会话，也能从上次停下的步骤继续。

**开发中 · 仅适配 Codex**　已支持从本地构建的 CLI 初始化项目，尚未发布到 npm。

## 开发计划

### 已实现

- [x] TypeScript CLI、Zod 数据校验、文件存储和单文件构建
- [x] 任务创建、列表、切换、批准、返工、重新规划与归档
- [x] 五个 Codex 角色及需求、调研、设计、实施、验收模板
- [x] 启动、需求澄清、恢复、收尾、初始化规范、更新规范六个 Skill
- [x] 项目规范索引、按角色读取上下文与规范变更保护
- [x] 项目状态、状态机和任务服务自动化测试
- [x] 创建任务切换保护、计划摘要校验与逐项验收证据检查
- [x] `devrelay init`，支持入口合并、冲突预检和重复安装

### 下一阶段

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

## 给其他项目安装 DevRelay

完成上面的构建后，从 DevRelay 仓库运行以下命令，将示例路径替换为业务项目根目录。目录不存在时会创建。

```sh
node dist/devrelay.mjs init /path/to/project
cd /path/to/project
node .devrelay/scripts/devrelay.mjs status
```

也可以将单个 `dist/devrelay.mjs` 复制到其他机器，在业务项目根目录执行 `node /path/to/devrelay.mjs init`。`init -C /path/to/project` 与位置参数等效。目标项目只需要 Node.js，不需要安装 npm 依赖。

安装会写入五个角色、六个技能、工作流、五份任务模板和独立脚本。`.devrelay/spec/` 只补齐缺失的索引与通用规范模板，保留已有规则，不分发 DevRelay 自身的项目规范。已有 `AGENTS.md` 保留原文并追加带标记的入口。不会复制源码项目的任务、指针或 Git 配置。

重复运行会跳过相同文件、补齐缺失文件。遇到内容不同的同名资源、已改动的入口区块或不安全的目标路径，会在写入前停止。先检查冲突列表，保留定制内容并手动合并。`init` 不执行强制覆盖或自动升级。若不希望跟踪本地任务，请在业务项目的 Git 忽略规则中添加 `.devrelay/tasks/` 和 `.devrelay/.current-task`。

## 用本地构建升级业务项目

在 DevRelay 源码仓库中构建并调用新版脚本。目标项目不需要安装 npm 依赖。

```sh
npm run build
node dist/devrelay.mjs version /path/to/project
node dist/devrelay.mjs update /path/to/project --dry-run
node dist/devrelay.mjs update /path/to/project
```

两个命令都可用 `-C /path/to/project` 指定目录，省略时使用当前目录。`version` 只读返回调用方版本 cliVersion 和项目安装版本 installedVersion，缺少清单时后者为 null。`--version` 仍只显示调用方版本。升级来源是你运行的脚本，不联网检查版本。同版本的不同构建也能升级，请确认调用的是期望的构建。

`init` 生成 `.devrelay/install.json`，记录版本和托管内容摘要，请与安装资源一起保留。预览列出 created、updated 和 unchanged，不修改目标。执行时补齐缺失资源，只替换仍匹配旧摘要的角色、技能、工作流、任务模板、脚本和 AGENTS.md 唯一标记区块。区块外指令、规范、任务及活动指针保持原样，不清理已停止分发的文件。

预检遇到定制内容、异常标记、损坏清单或托管路径符号链接时整批停止。无清单的旧安装须保留原脚本，已有资源与新构建相同时才能直接补建清单。有差异时先在空目录用新版 `init`，备份并逐项对比，手动合并，保留定制内容至托管范围外或暂缓更新。没有强制覆盖选项。

升级前备份项目并避免并发修改。替换按文件进行，清单最后写入。写入中断时不会自动回滚整批文件，可用同一构建再次预览并重试，若遇到不完整文件则先核对备份。

## 在 Codex 中使用

用 Codex 打开已初始化项目的根目录，可以自然语言描述需求，也可以显式调用以下技能。

| 技能 | 示例 | 行为 |
| --- | --- | --- |
| [relay-start](.agents/skills/relay-start/SKILL.md) | `$relay-start 给任务列表增加状态筛选` | 规划需求，按风险调研和设计，展示当前版本并等待批准 |
| [relay-brainstorm](.agents/skills/relay-brainstorm/SKILL.md) | `$relay-brainstorm 帮我梳理用户管理的第一版范围` | 先查证据，每轮只问一个关键问题，更新 PRD 后提交计划供确认 |
| [relay-continue](.agents/skills/relay-continue/SKILL.md) | `$relay-continue 查看上次做到哪一步` | 读取当前任务和文档。若仍在等待批准，仅展示计划 |
| [relay-finish](.agents/skills/relay-finish/SKILL.md) | `$relay-finish 总结验收结果` | 核对证据、汇总交付内容。只有明确要求时才归档 |
| [relay-init-spec](.agents/skills/relay-init-spec/SKILL.md) | `$relay-init-spec 调研本项目的现有规范` | 给出有源码依据的候选规则，经确认后增量保存 |
| [relay-update-spec](.agents/skills/relay-update-spec/SKILL.md) | `$relay-update-spec 后端接口统一使用分页响应` | 先查重与检查冲突，展示差异并等待确认 |

主会话按 [工作流](.devrelay/workflow.md) 协调 Plan、Research、Architect、Implement、Check 五个角色。计划获批后，Implement 按范围实施，Check 独立验收。失败项退回修复，缺少关键证据时暂停。

## 让任务使用项目规范

首次安装后，在 Codex 运行 `$relay-init-spec`。从 `.devrelay/spec/index.md` 查看规范文件、适用范围和用途。通用规则写入 `common.md`，模块规则按需建立，例如 `backend/api.md`。规范维护不创建或切换任务。

规划时由 Codex 按索引选择规范，并写入任务的 `context.json`。以下示例要求两个角色都读取通用规范：

```json
{
  "common": [{"file": ".devrelay/spec/common.md", "reason": "通用约定"}],
  "implement": [],
  "check": []
}
```

在业务项目根目录查询当前任务的去重清单：

```sh
node .devrelay/scripts/devrelay.mjs task context implement
node .devrelay/scripts/devrelay.mjs task context check
```

命令只返回路径和用途，不自动决定规范是否适用。共享约束放在 common，角色专用资料放对应数组。路径使用仓库相对路径，不能通过符号链接引用。提交后，改动已选规范须 `task replan` 并重新提交确认；未引用的规则不影响当前审批。旧安装请先在空目录初始化新版，再对比合并资源，避免覆盖已有配置。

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
