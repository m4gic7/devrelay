import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { TaskService } from '../src/core/task/service.js'
import { TaskStatus, ReviewResult } from '../src/core/task/status.js'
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
    const second = await service.create('示例')
    expect(first.id).not.toBe(second.id)
    expect(await service.list()).toEqual(expect.arrayContaining([first, second]))
    await service.use(first.id)
    expect(await new TaskService(fileTaskStore(project)).current()).toEqual(first)
  })

  it('无任务或未经批准时不能实施，拒绝后原记录不变', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    await expect(service.transition(TaskStatus.IMPLEMENTING)).rejects.toThrow('当前没有活动任务')
    await service.create('等待批准')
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

  it('执行完整工作流并在归档后清除当前指针', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    await service.create('完成完整流程')

    await service.transition(TaskStatus.PENDING_APPROVAL)
    const approved = await service.transition(TaskStatus.APPROVED)
    expect(approved.approval.approved).toBe(true)
    expect(approved.approval.revision).toBe(approved.planRevision)

    await service.transition(TaskStatus.IMPLEMENTING)
    await service.transition(TaskStatus.REVIEWING)
    const passed = await service.transition(TaskStatus.PASSED)
    expect(passed.review.result).toBe(ReviewResult.PASS)
    expect(passed.review.round).toBe(1)

    await service.transition(TaskStatus.COMPLETED)
    const archived = await service.transition(TaskStatus.ARCHIVED)
    expect(archived.status).toBe(TaskStatus.ARCHIVED)
    expect(await service.current()).toBeNull()
  })

  it('重新规划时递增版本并清除旧批准和验收结果', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    await service.create('需要重新规划')

    await service.transition(TaskStatus.PENDING_APPROVAL)
    await service.transition(TaskStatus.APPROVED)
    await service.transition(TaskStatus.IMPLEMENTING)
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
    await service.create('返工测试')
    await service.transition(TaskStatus.PENDING_APPROVAL)
    await service.transition(TaskStatus.APPROVED)
    await service.transition(TaskStatus.IMPLEMENTING)
    await service.transition(TaskStatus.REVIEWING)
    const failed = await service.transition(TaskStatus.FAILED)
    expect(failed.review).toEqual({ result: ReviewResult.FAIL, round: 1 })
    await expect(service.transition(TaskStatus.COMPLETED)).rejects.toThrow('不允许任务状态')
    expect(await service.current()).toEqual(failed)
    await service.transition(TaskStatus.IMPLEMENTING)
    await service.transition(TaskStatus.REVIEWING)
    const passed = await service.transition(TaskStatus.PASSED)
    expect(passed.review).toEqual({ result: ReviewResult.PASS, round: 2 })
  })

  it('不允许对已归档任务再次切换', async () => {
    const project = await createProject()
    const service = new TaskService(fileTaskStore(project))
    const task = await service.create('归档测试')
    await service.transition(TaskStatus.PENDING_APPROVAL)
    await service.transition(TaskStatus.APPROVED)
    await service.transition(TaskStatus.IMPLEMENTING)
    await service.transition(TaskStatus.REVIEWING)
    await service.transition(TaskStatus.PASSED)
    await service.transition(TaskStatus.COMPLETED)
    await service.transition(TaskStatus.ARCHIVED)

    await expect(service.use(task.id)).rejects.toThrow('不能切换到已归档任务')
  })
})
