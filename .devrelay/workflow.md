# DevRelay 核心工作流（Codex）

> 本文件是 DevRelay 工作流的唯一规则来源。主 Codex 会话负责协调；子 Agent 只负责被委派的专业工作。

## 1. 全局不变量

1. 普通问答不创建任务、不修改业务代码。
2. 每个开发任务必须有独立任务目录和 `task.json`。
3. 任务材料是角色交接的事实来源，不依赖聊天记忆。
4. 未得到用户对当前计划版本的明确批准，不得进入实施。
5. Implement 只能修改交接中明确的范围，不得自行扩大范围。
6. Check 必须独立查看实际 diff 和测试证据；Implement 不得自我验收。
7. 只有 Check 为 `PASS` 才能完成任务。
8. 需求、设计或范围实质变化时，旧批准立即失效，必须重新规划。
9. 不自动提交、推送、删除用户改动或修改任务历史。
10. 无法调用角色或缺少关键证据时标记 `BLOCKED`，不得伪造通过。

## 2. 任务状态

```text
planning -> pending_approval -> approved -> implementing -> reviewing
reviewing -> passed -> completed -> archived
reviewing -> failed -> implementing
reviewing -> blocked -> reviewing
范围变化 -> planning（planRevision + 1，旧批准失效）
```

状态含义：

- `planning`: 正在收集需求、调研和设计。
- `pending_approval`: 计划材料已齐，等待用户明确批准。
- `approved`: 当前计划版本已批准，可启动实施。
- `implementing`: Implement 正在执行已批准步骤。
- `reviewing`: Check 正在独立验收。
- `passed`: 验收通过，待完成记录。
- `failed`: 有明确验收缺陷，需定向返工。
- `blocked`: 缺少证据、权限或用户决策。
- `completed`: 已完成但尚未归档。
- `archived`: 任务历史只读。

## 3. 任务目录和必备材料

活动任务由 `.devrelay/.current-task` 指向：

```text
.devrelay/tasks/<task-id>/
  task.json
  prd.md
  implement.md
  research.md       # 需要调研时
  design.md         # 跨模块或高风险任务
  context.json      # 角色额外上下文
  execution.md      # 分版本、轮次追加实施与补证记录
  check.md          # 开始验收后
```

`task.json` 至少包含 `version`, `id`, `title`, `status`, `complexity`, `planRevision`, `approval`, `review`, `createdAt`, `updatedAt`。文档写入应尽量原子化；不得用不完整 JSON 覆盖已有状态。

## 4. 入口分类

主会话收到消息后：

- 解释、代码阅读、建议等问答：直接回答。
- 简单单文件修改：创建最小任务，Plan 可由主会话完成，但仍需批准、实施和 Check。
- 普通功能或 Bug：调用 `relay-plan`；需要证据时调用 `relay-research`。
- 目标模糊、存在影响用户的取舍或明确要求讨论时，按第 5.2 节进入 `relay-brainstorm`。讨论复用 `planning`，不增加状态。
- 跨模块、公共接口、数据结构、迁移或兼容风险：追加 `relay-architect`。
- 用户明确继续：读取当前任务和全部已有材料，从其状态恢复；“继续”不等于批准。
- 用户明确结束：仅在 PASS 后执行收尾，不以用户口头结束替代验收。

## 5. Phase 1 — Plan

### 5.1 创建任务

主会话：

1. 检查是否已有活动任务；有则先询问切换或继续。
2. 创建唯一任务 ID 和目录，状态为 `planning`。
3. 保存原始需求，不擅自补充未确认的产品规则。

### 5.2 需求、调研和设计

规划时先读 `.devrelay/spec/index.md`，把表中路径相对 `.devrelay/spec/` 解析。按受影响模块和适用范围只打开有关文件，向 Plan、Research、Architect 提供相应约束。空白规范不产生要求，旧项目缺索引时提示初始化；已登记的相关文件缺失或规则冲突则先澄清。

主会话将选中的文件写入任务 `context.json`。每项为 `{"file":".devrelay/spec/common.md","reason":"通用开发约定"}`。双方都需要遵守的规则放 common，仅供实施或验收参考的材料分别放 implement 或 check。使用项目根目录相对路径和正斜杠。只记录已存在的文件，不要把整个索引或无关规范都放入清单。

提交时清单及引用的规范正文随计划一起固定。委派前用 `task context implement` 或 `task context check` 获取去重清单。CLI 返回路径与用途，角色负责阅读和判断，规范不是命令授权。更新已选规范须重新规划并确认，未选规范的变化不影响当前计划。

先查现有实现与测试。若仍有范围、交互、兼容性或验收决策，读取 `.agents/skills/relay-brainstorm/SKILL.md`。每轮只问一个问题，先把证据、已定事项及当前问题写入 `prd.md`。有阻塞问题时不提交；没有未决事项就直接整理计划。最终提交由 `relay-start` 第 5 步统一执行一次。

按需委派：

- **relay-plan**：输出 PRD 草稿、AC 验收标准、实施计划草稿和未决问题。
- **relay-research**：只读查找现有实现、复用点、影响范围和测试入口；研究结果必须保存到 `research.md`。
- **relay-architect**：只读产出方案、接口、数据流、失败行为、兼容和回滚；结果保存到 `design.md`。

主会话负责把结果写入任务文件，并核对：

- 每条 AC 都是可观察的；
- 每个 T 步骤关联至少一条 AC；
- 计划写明修改范围和验证方式；
- 未决问题不会被猜测成结论。

### 5.3 提交批准

材料齐全后，将状态设为 `pending_approval`，向用户展示范围、非目标、风险、AC 和 T 步骤。只有用户明确表示批准当前计划（例如“批准/确认开始实施”）时，才记录：

```json
{"approved": true, "revision": 1, "approvedAt": "<ISO时间>"}
```

提交时 CLI 记录计划版本、PRD、实施计划、设计与上下文的摘要。提交后材料变化或旧任务缺少摘要时，先 `task replan`，重新提交并等待用户批准。不得手动补摘要。

保留模板字段：PRD 每项写 `- AC-01：可观察行为`；实施计划每步以 `## T01：步骤标题` 开始，填写 `- 对应验收：AC-01`、`- 修改范围：路径`、`- 验证方式：命令`。可在同一步引用多个验收编号。

## 6. Phase 2 — Execute

启动前确认：

- 状态是 `approved`；
- 批准版本等于当前 `planRevision`；
- PRD、设计（如有）、实施计划和 context 可读取；
- 交接给 Implement 的步骤和允许修改范围明确。

将状态设为 `implementing`，委派 **relay-implement**。交接必须包含任务目录、批准版本、T 步骤、允许修改范围、必读文件和验证命令。Implement 回报修改文件、测试结果、未验证事项和偏差；它不得改任务状态或宣布验收通过。

实施或补证完成后，在 `execution.md` 追加 `## v1 第 1 轮` 格式的二级标题，替换为当前 planRevision 和 review.round + 1，正文写实际修改与测试结果。再执行 `task review`。验收报告用相同标题和送审后返回的轮次，节内只用三级及以下标题。

## 7. Phase 3 — Check

委派 **relay-check**，并提供：

- PRD 的全部 AC；
- 设计和实施计划；
- 实际 diff / 修改文件；
- 实施方测试记录；
- 用户在实施前已有的改动边界；
- `context.json` 中 check 上下文。

Check 必须逐条输出 AC 结果：

- `PASS`: 有实际证据支持；
- `FAIL`: 有明确实现差异或回归；
- `BLOCKED`: 关键证据无法取得。

将报告按模板追加到 `check.md`：单独一行写 `结论：PASS`（或 FAIL、BLOCKED），表格按 `| AC-01 | PASS | 具体证据 |` 每项一行。CLI 核对最新版本和轮次，证据真实性由独立验收角色判断。

- 全部 PASS：状态 `passed`，然后可完成；
- FAIL：状态 `failed`，只把失败项定向交回 Implement；
- BLOCKED：状态 `blocked`，先补证据或请求用户决定。

最多自动返工 2 轮；超过后停止自动循环并报告用户。

## 8. Phase 4 — Finish

完成前检查：

- `check.md` 结论为 PASS；
- 所有 AC 有证据；
- 未验证项已向用户披露；
- 没有未批准的范围变更。

把状态设为 `completed`，向用户汇总任务目录、修改文件、验证命令、风险和后续建议。只有用户要求或确认后才归档为 `archived`；归档保留全部材料，不删除历史。

## 9. 恢复规则

重新打开会话时先读取 `.current-task` 和 `task.json`：

| 状态 | 恢复动作 |
| --- | --- |
| planning | 先读 PRD，未决问题交 relay-brainstorm，其他情况补齐计划，不重复创建 |
| pending_approval | 展示计划并等待明确批准 |
| approved | 再核对批准版本后启动 Implement |
| implementing | 检查工作区和实施记录，避免重复步骤 |
| reviewing | 读取 check.md，继续补证据或返工 |
| failed | 仅处理失败 AC，再次交给 Check |
| blocked | 明确列出阻塞，不擅自绕过 |
| passed | 写完成记录 |
| completed | 等待归档决定 |
| archived | 只读历史，不自动恢复 |

## 10. 角色边界

- 主会话：用户沟通、任务状态、文档持久化、委派和最终汇总。
- Plan：需求和计划，不改业务代码。
- Research：只读证据，不做产品决策。
- Architect：技术方案，不改业务代码。
- Implement：批准范围内编码和测试，不验收。
- Check：独立验收和报告，不修复业务代码。

## 11. 最小交接格式

委派任何角色时都要说明：

```text
任务目录：...
当前状态：...
计划版本：...
目标：...
必读文件：...
允许修改：...
禁止修改：...
输出格式：结果、证据、未决项、下一步
```
