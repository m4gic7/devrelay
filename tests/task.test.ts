import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { TaskService } from '../src/core/task/service.js'
import { TaskStatus, ReviewResult } from '../src/core/task/enums.js'
import { assertTransition } from '../src/core/task/state-machine.js'
import { fileTaskStore } from '../src/storage/task-store.js'

const projects: string[] = []

async function createProject() {
  const project = await mkdtemp(join(tmpdir(), 'devrelay-task-test-'))
  projects.push(project)
  return project
}

afterEach(async () => {
  await Promise.all(projects.splice(0).map(project => rm(project, { recursive: true, force: true })))
})

// 在临时项目中准备真实材料，避免测试只验证状态而跳过文件校验。
async function preparePlan(project: string, service: TaskService) {
  const { id } = await service.create('完善登录')
  const dir = join(project, '.devrelay', 'tasks', id)
  await writeFile(join(dir, 'prd.md'), '- AC-01：合法用户登录成功')
  await writeFile(join(dir, 'implement.md'), '## T01：完善登录\n- 对应验收：AC-01\n- 修改范围：src\n- 验证方式：npm test')
  return dir
}

function recordExecution(dir: string, round = 1) {
  return writeFile(join(dir, 'execution.md'), `## v1 第 ${round} 轮\n完善登录逻辑，npm test 通过`)
}

function report(round = 1) {
  return `## v1 第 ${round} 轮\n结论：PASS\n| AC-01 | PASS | 登录测试通过 |`
}

describe('任务状态机', () => {
  it('允许工作流按顺序流转', () => {
    expect(() => assertTransition(TaskStatus.PLANNING, TaskStatus.PENDING_APPROVAL)).not.toThrow()
    expect(() => assertTransition(TaskStatus.PENDING_APPROVAL, TaskStatus.APPROVED)).not.toThrow()
    expect(() => assertTransition(TaskStatus.APPROVED, TaskStatus.IMPLEMENTING)).not.toThrow()
    expect(() => assertTransition(TaskStatus.IMPLEMENTING, TaskStatus.REVIEWING)).not.toThrow()
    expect(() => assertTransition(TaskStatus.REVIEWING, TaskStatus.PASSED)).not.toThrow()
    expect(() => assertTransition(TaskStatus.PASSED, TaskStatus.COMPLETED)).not.toThrow()
    expect(() => assertTransition(TaskStatus.COMPLETED, TaskStatus.ARCHIVED)).not.toThrow()
  })

  it('拒绝跳过批准或验收的流转', () => {
    expect(() => assertTransition(TaskStatus.PLANNING, TaskStatus.IMPLEMENTING)).toThrow()
    expect(() => assertTransition(TaskStatus.IMPLEMENTING, TaskStatus.COMPLETED)).toThrow()
    expect(() => assertTransition(TaskStatus.ARCHIVED, TaskStatus.PLANNING)).toThrow()
  })
})

describe('TaskService', () => {
  it("仅引用的规范变化会使批准失效，恢复和送审均须重新确认", async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const dir = await preparePlan(project, service)
    const rule = { file: ".devrelay/spec/common.md", reason: "编码约定" }
    await mkdir(join(project, ".devrelay/spec"))
    await writeFile(join(project, rule.file), "原规则")
    await writeFile(join(dir, "context.json"), JSON.stringify({ common: [rule], implement: [rule] }))
    expect(await service.context("implement")).toEqual([rule])
    await service.transition(TaskStatus.PENDING_APPROVAL)
    await service.transition(TaskStatus.APPROVED)
    await writeFile(join(project, ".devrelay/spec/other.md"), "无关规则")
    const started = await service.transition(TaskStatus.IMPLEMENTING)
    await recordExecution(dir)
    await writeFile(join(project, rule.file), "新规则")
    await expect(service.context("implement")).rejects.toThrow("replan")
    await expect(service.transition(TaskStatus.REVIEWING)).rejects.toThrow("replan")
    expect(await service.current()).toEqual(started)
    await service.transition(TaskStatus.PLANNING)
    await service.transition(TaskStatus.PENDING_APPROVAL)
    expect(await service.context("check")).toEqual([rule])
  })

  it("兼容空清单，拒绝未知角色、损坏的清单、缺失文件与越界路径", async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const dir = await preparePlan(project, service)
    const context = join(dir, "context.json")
    await writeFile(context, "{}")
    expect(await service.context("check")).toEqual([])
    await expect(service.context("unknown")).rejects.toThrow()
    await writeFile(context, "{")
    await expect(service.context("implement")).rejects.toThrow("context.json")
    for (const file of [".devrelay/spec/missing.md", "../outside.md", "/tmp/test.md"]) {
      await writeFile(context, JSON.stringify({ common: [{ file, reason: "测试" }] }))
      await expect(service.transition(TaskStatus.PENDING_APPROVAL)).rejects.toThrow()
    }
    await writeFile(context, JSON.stringify({ common: [{ file: ".devrelay/Spec/common.md", reason: "大小写测试" }] }))
    await expect(service.transition(TaskStatus.PENDING_APPROVAL)).rejects.toThrow("精确的小写")
  })

  it("优先用自定义模板，缺失项回退默认模板，不覆盖已填写内容", async () => {
    const project = await createProject()
    const templates = join(project, ".devrelay", "templates")
    await mkdir(templates, { recursive: true })
    await writeFile(join(templates, "prd.md"), "自定义需求")
    const store = fileTaskStore(project)
    const { id } = await new TaskService(store).create("模板")
    expect(await store.readDocument(id, "prd.md")).toBe("自定义需求")
    expect(await store.readDocument(id, "implement.md")).toBe(await readFile(".devrelay/templates/implement.md", "utf8"))
    await writeFile(join(templates, "prd.md"), "模板已更新")
    await store.createDocuments(id)
    expect(await store.readDocument(id, "prd.md")).toBe("自定义需求")
  })

  it("旧记录可读取，无摘要或批准版本不一致不能启动", async () => {
    const project = await createProject()
    const store = fileTaskStore(project)
    const service = new TaskService(store)
    await preparePlan(project, service)
    await service.transition(TaskStatus.PENDING_APPROVAL)
    const approved = await service.transition(TaskStatus.APPROVED)
    await store.write({ ...approved, approval: { ...approved.approval, revision: 2 } })
    await expect(service.transition(TaskStatus.IMPLEMENTING)).rejects.toThrow("批准")
    delete approved.planDigest
    await store.write(approved)
    expect(await service.current()).toEqual(approved)
    await expect(service.transition(TaskStatus.IMPLEMENTING)).rejects.toThrow("replan")
    expect((await service.transition(TaskStatus.PLANNING)).planRevision).toBe(2)
  })

  it('拒绝空白标题，不创建工作区', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    await expect(service.create('   ')).rejects.toThrow('任务标题不能为空')
    expect(await service.list()).toEqual([])
    expect(existsSync(join(project, '.devrelay'))).toBe(false)
  })

  it('同名任务互不覆盖，切换后重新打开仍能读取选中的任务', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const first = await service.create('示例')
    await expect(service.create('示例')).rejects.toThrow()
    expect(await service.current()).toEqual(first)
    expect(await service.list()).toEqual([first])
    const second = await service.create('示例', undefined, true)
    expect(await service.current()).toEqual(second)
    expect(first.id).not.toBe(second.id)
    expect(await service.list()).toEqual(expect.arrayContaining([first, second]))
    await service.use(first.id)
    expect(await new TaskService(fileTaskStore(project)).current()).toEqual(first)
  })

  it('无任务或未经批准时不能实施，拒绝后原记录不变', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    await expect(service.transition(TaskStatus.IMPLEMENTING)).rejects.toThrow('当前没有活动任务')
    await preparePlan(project, service)
    const pending = await service.transition(TaskStatus.PENDING_APPROVAL)
    await expect(service.transition(TaskStatus.IMPLEMENTING)).rejects.toThrow('不允许任务状态')
    expect(await service.current()).toEqual(pending)
  })

  it('创建任务并生成初始文档和当前指针', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))

    const task = await service.create('实现用户登录')

    expect(task.status).toBe(TaskStatus.PLANNING)
    expect(task.planRevision).toBe(1)
    expect(await service.current()).toEqual(task)
    expect(await readFile(join(project, '.devrelay', '.current-task'), 'utf8')).toContain(task.id)
    expect(existsSync(join(project, '.devrelay', 'tasks', task.id, 'task.json'))).toBe(true)
    expect(existsSync(join(project, '.devrelay', 'tasks', task.id, 'prd.md'))).toBe(true)
    expect(existsSync(join(project, '.devrelay', 'tasks', task.id, 'implement.md'))).toBe(true)
    expect(existsSync(join(project, '.devrelay', 'tasks', task.id, 'context.json'))).toBe(true)
  })

  it('模板未填写时不能提交，原任务保持不变', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const task = await service.create('空白模板')
    await expect(service.transition(TaskStatus.PENDING_APPROVAL)).rejects.toThrow()
    expect(await service.current()).toEqual(task)
  })

  it.each([
    [TaskStatus.PENDING_APPROVAL, TaskStatus.APPROVED, 'prd.md'],
    [TaskStatus.APPROVED, TaskStatus.IMPLEMENTING, 'implement.md'],
  ] as const)('%s 后篡改 %s 所需材料时不得流转', async (state, target, file) => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const dir = await preparePlan(project, service)
    await service.transition(TaskStatus.PENDING_APPROVAL)
    if (state === TaskStatus.APPROVED) await service.transition(state)
    const before = await service.current()
    await writeFile(join(dir, file), '\n新增要求：登录失败必须提示错误', { flag: 'a' })
    await expect(service.transition(target)).rejects.toThrow()
    expect(await service.current()).toEqual(before)
  })

  it('缺少本轮实施记录、验收报告或证据时不能推进', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const dir = await preparePlan(project, service)
    await service.transition(TaskStatus.PENDING_APPROVAL)
    await service.transition(TaskStatus.APPROVED)
    const started = await service.transition(TaskStatus.IMPLEMENTING)
    await expect(service.transition(TaskStatus.REVIEWING)).rejects.toThrow()
    expect(await service.current()).toEqual(started)
    await recordExecution(dir)
    const reviewing = await service.transition(TaskStatus.REVIEWING)
    await expect(service.transition(TaskStatus.PASSED)).rejects.toThrow()
    const check = join(dir, 'check.md')
    await writeFile(check, report().replace('登录测试通过', ''))
    await expect(service.transition(TaskStatus.PASSED)).rejects.toThrow()
    expect(await service.current()).toEqual(reviewing)
    await writeFile(check, report())
    const passed = await service.transition(TaskStatus.PASSED)
    await writeFile(check, '')
    await expect(service.transition(TaskStatus.COMPLETED)).rejects.toThrow()
    expect(await service.current()).toEqual(passed)
  })

  it('执行完整工作流并在归档后清除当前指针，禁止再次激活', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const dir = await preparePlan(project, service)

    await service.transition(TaskStatus.PENDING_APPROVAL)
    const approved = await service.transition(TaskStatus.APPROVED)
    expect(approved.approval.approved).toBe(true)
    expect(approved.approval.revision).toBe(approved.planRevision)

    await service.transition(TaskStatus.IMPLEMENTING)
    await recordExecution(dir)
    await service.transition(TaskStatus.REVIEWING)
    await writeFile(join(dir, 'check.md'), report())
    const passed = await service.transition(TaskStatus.PASSED)
    expect(passed.review.result).toBe(ReviewResult.PASS)
    expect(passed.review.round).toBe(1)

    await service.transition(TaskStatus.COMPLETED)
    const archived = await service.transition(TaskStatus.ARCHIVED)
    expect(archived.status).toBe(TaskStatus.ARCHIVED)
    expect(await service.current()).toBeNull()
    await expect(service.use(archived.id)).rejects.toThrow('不能切换到已归档任务')
    expect(await service.current()).toBeNull()
  })

  it('重新规划时递增版本并清除旧批准和验收结果', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const dir = await preparePlan(project, service)

    await service.transition(TaskStatus.PENDING_APPROVAL)
    await service.transition(TaskStatus.APPROVED)
    await service.transition(TaskStatus.IMPLEMENTING)
    await recordExecution(dir)
    await service.transition(TaskStatus.REVIEWING)
    const blocked = await service.transition(TaskStatus.BLOCKED)
    expect(blocked.review.result).toBe(ReviewResult.BLOCKED)
    await expect(service.transition(TaskStatus.COMPLETED)).rejects.toThrow('不允许任务状态')
    const planning = await service.transition(TaskStatus.PLANNING)
    expect(planning.planRevision).toBe(2)
    expect(planning.approval.approved).toBe(false)
    expect(planning.approval.revision).toBeNull()
    expect(planning.review.result).toBeNull()
    expect(planning.review.round).toBe(0)
    expect(planning.approval.approvedAt).toBeNull()
    await expect(service.transition(TaskStatus.IMPLEMENTING)).rejects.toThrow('不允许任务状态')
    await service.transition(TaskStatus.PENDING_APPROVAL)
    expect((await service.transition(TaskStatus.APPROVED)).approval.revision).toBe(2)
  })

  it('验收失败不能直接完成，返工后第二轮验收可通过', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const dir = await preparePlan(project, service)
    await service.transition(TaskStatus.PENDING_APPROVAL)
    await service.transition(TaskStatus.APPROVED)
    await service.transition(TaskStatus.IMPLEMENTING)
    await recordExecution(dir)
    await service.transition(TaskStatus.REVIEWING)
    const failed = await service.transition(TaskStatus.FAILED)
    expect(failed.review).toEqual({ result: ReviewResult.FAIL, round: 1 })
    await expect(service.transition(TaskStatus.COMPLETED)).rejects.toThrow('不允许任务状态')
    expect(await service.current()).toEqual(failed)
    await service.transition(TaskStatus.IMPLEMENTING)
    await expect(service.transition(TaskStatus.REVIEWING)).rejects.toThrow()
    await recordExecution(dir, 2)
    await service.transition(TaskStatus.REVIEWING)
    await writeFile(join(dir, 'check.md'), report())
    await expect(service.transition(TaskStatus.PASSED)).rejects.toThrow()
    await writeFile(join(dir, 'check.md'), report(2))
    const passed = await service.transition(TaskStatus.PASSED)
    expect(passed.review).toEqual({ result: ReviewResult.PASS, round: 2 })
  })
})
