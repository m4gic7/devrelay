// TaskService：提供创建、查询和状态流转的应用服务。
import { randomUUID } from 'node:crypto'
import { ReviewResult, TaskStatus } from './status.js'
import { TaskComplexity, taskSchema, type Task } from './schema.js'
import { assertTransition } from './state-machine.js'
import type { TaskStore } from '../../storage/task-store.js'

export class TaskService {
  constructor(private readonly store: TaskStore) {}

  /** 先保存任务和初始文档，再将当前指针指向新任务。 */
  async create(title: string, complexity: TaskComplexity = TaskComplexity.NORMAL): Promise<Task> {
    if (!title.trim()) throw new Error('任务标题不能为空')
    const now = new Date().toISOString()
    const slug = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'task'
    // 追加随机后缀，避免同一天创建同名任务时覆盖已有目录。
    const id = `${now.slice(0, 10).replaceAll('-', '')}-${slug}-${randomUUID().slice(0, 8)}`
    const task = taskSchema.parse({
      version: 1, id, title: title.trim(), status: TaskStatus.PLANNING, complexity,
      planRevision: 1, approval: { approved: false, revision: null, approvedAt: null },
      review: { result: null, round: 0 }, createdAt: now, updatedAt: now,
    })
    await this.store.write(task)
    await this.store.createDocuments(id)
    await this.store.writeCurrentId(id)
    return task
  }

  /** 列出所有可读取的任务，包括已归档记录。 */
  async list(): Promise<Task[]> { return this.store.list() }

  /** 当前指针不存在时返回 null，不自动选择最近的任务。 */
  async current(): Promise<Task | null> {
    const id = await this.store.readCurrentId()
    return id ? this.store.read(id) : null
  }

  /** 仅切换活动指针，不改变任务自身的进度。 */
  async use(id: string): Promise<Task> {
    const task = await this.store.read(id)
    if (task.status === TaskStatus.ARCHIVED) throw new Error('不能切换到已归档任务')
    await this.store.writeCurrentId(id)
    return task
  }

  /** 先校验目标状态，再一次性保存状态和关联的批准、验收记录。 */
  async transition(to: TaskStatus): Promise<Task> {
    const task = await this.current()
    if (!task) throw new Error('当前没有活动任务')
    assertTransition(task.status, to)
    const now = new Date().toISOString()
    const next = { ...task, status: to, updatedAt: now }
    if (to === TaskStatus.APPROVED) next.approval = { approved: true, revision: task.planRevision, approvedAt: now }
    if (to === TaskStatus.PLANNING) {
      // 新计划不能继承旧版本的批准或验收结果。
      next.planRevision += 1
      next.approval = { approved: false, revision: null, approvedAt: null }
      next.review = { result: null, round: 0 }
    }
    if (to === TaskStatus.REVIEWING) next.review = { ...task.review, round: task.review.round + 1 }
    if (to === TaskStatus.PASSED) next.review = { ...task.review, result: ReviewResult.PASS }
    if (to === TaskStatus.FAILED) next.review = { ...task.review, result: ReviewResult.FAIL }
    if (to === TaskStatus.BLOCKED) next.review = { ...task.review, result: ReviewResult.BLOCKED }
    const checked = taskSchema.parse(next)
    await this.store.write(checked)
    if (to === TaskStatus.ARCHIVED) await this.store.clearCurrentId()
    return checked
  }
}
