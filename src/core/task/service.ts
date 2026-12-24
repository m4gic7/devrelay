// TaskService：提供创建、查询和状态流转的应用服务。
import { createHash, randomUUID } from "node:crypto"
import { ReviewResult, TaskStatus, TaskComplexity } from "./enums.js"
import { taskSchema, type Task } from "./schema.js"
import { assertTransition } from './state-machine.js'
import type { TaskStore } from '../../storage/task-store.js'
import { z } from 'zod'

const entries = z.array(z.object({ file: z.string().trim().min(1), reason: z.string().trim().min(1) })).default([])
const contextSchema = z.strictObject({ common: entries, implement: entries, check: entries })

/** 兼容早期的空对象；格式错误不能被静默当作没有规范。 */
function parseContext(raw: string | null) {
  if (raw === null) throw new Error('任务缺少 context.json')
  try {
    return contextSchema.parse(JSON.parse(raw))
  } catch (error) {
    throw new Error('context.json 格式错误：' + String(error))
  }
}

export class TaskService {
  constructor(private readonly store: TaskStore) {}

  /** 先保存任务和初始文档，再将当前指针指向新任务。 */
  async create(title: string, complexity: TaskComplexity = TaskComplexity.NORMAL, switchCurrent = false): Promise<Task> {
    if (!switchCurrent && await this.store.readCurrentId() !== null) {
      throw new Error("已有当前任务，确认新建并切换时请使用 --switch")
    }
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
    if (id === null) return null
    const task = await this.store.read(id)
    if (task.id !== id || task.status === TaskStatus.ARCHIVED) throw new Error(`活动任务指针失效：${id}`)
    return task
  }

  /** 仅切换活动指针，不改变任务自身的进度。 */
  async use(id: string): Promise<Task> {
    const task = await this.store.read(id)
    if (task.status === TaskStatus.ARCHIVED) throw new Error('不能切换到已归档任务')
    await this.store.writeCurrentId(id)
    return task
  }

  /** 角色清单按公共、专属顺序去重，返回路径和用途，不把文件全文塞进输出。 */
  async context(role: string) {
    if (role !== 'implement' && role !== 'check') throw new Error('角色仅支持 implement 或 check')
    const task = await this.current()
    if (!task) throw new Error('当前没有活动任务')
    const data = task.status === TaskStatus.PLANNING
      ? parseContext(await this.store.readDocument(task.id, 'context.json'))
      : (await this.planMaterials(task)).data
    const files = new Set<string>()
    const items = [...data.common, ...data[role]].filter(({ file }) => {
      if (files.has(file)) return false
      files.add(file)
      return true
    })
    if (task.status === TaskStatus.PLANNING) {
      for (const file of files) await this.store.contextFile(file)
    }
    return items
  }

  /** 提交与后续流转使用相同材料，避免把批准沿用到被修改的计划。 */
  private async planMaterials(task: Task) {
    const read = (name: string) => this.store.readDocument(task.id, name)
    const [prd, plan, design, context] = await Promise.all([
      read("prd.md"), read("implement.md"), read("design.md"), read("context.json"),
    ])
    const data = parseContext(context)
    const files = new Set([...data.common, ...data.implement, ...data.check].map(item => item.file))
    // 只绑定已选择的规范。其他资料可能是实施中要修改的源码，不能锁定其内容。
    const specs: string[] = []
    for (const file of files) {
      const spec = await this.store.contextFile(file, true)
      if (spec !== undefined) specs.push(spec)
    }
    const digest = createHash("sha256").update(JSON.stringify([
      task.id, task.planRevision, prd, plan, design, context, ...specs,
    ])).digest("hex")
    if (task.status !== TaskStatus.PLANNING && task.planDigest !== digest) {
      throw new Error("计划材料已变更或缺少摘要，请先 task replan 并重新提交批准")
    }
    return { data, digest, criteria: validatePlan(prd ?? "", plan ?? "") }
  }

  /** 进入实施或验收之前核对版本、批准和本轮证据。 */
  private async validateMaterials(task: Task, to: TaskStatus) {
    const { digest, criteria } = await this.planMaterials(task)
    const read = (name: string) => this.store.readDocument(task.id, name)
    if (to === TaskStatus.PENDING_APPROVAL || to === TaskStatus.APPROVED) return digest

    const approval = task.approval
    if (!approval.approved || !approval.approvedAt || approval.revision !== task.planRevision) {
      throw new Error("当前计划版本尚未获得批准，请重新规划")
    }
    if (to === TaskStatus.REVIEWING) {
      const record = latestRound(await read("execution.md"), task.planRevision, task.review.round + 1)
      if (!record.trim()) throw new Error("缺少本轮实施记录 execution.md")
    }
    if (to === TaskStatus.PASSED || to === TaskStatus.COMPLETED) {
      if (to === TaskStatus.COMPLETED && task.review.result !== ReviewResult.PASS) {
        throw new Error("验收结果不是 PASS，不能完成任务")
      }
      const report = latestRound(await read("check.md"), task.planRevision, task.review.round)
      validateReport(report, criteria)
    }
    return digest
  }

  /** 先校验目标状态，再一次性保存状态和关联的批准、验收记录。 */
  async transition(to: TaskStatus): Promise<Task> {
    const task = await this.current()
    if (!task) throw new Error('当前没有活动任务')
    assertTransition(task.status, to)
    const now = new Date().toISOString()
    const next = { ...task, status: to, updatedAt: now }
    if (to !== TaskStatus.PLANNING && to !== TaskStatus.ARCHIVED) {
      next.planDigest = await this.validateMaterials(task, to)
    }
    if (to === TaskStatus.APPROVED) next.approval = { approved: true, revision: task.planRevision, approvedAt: now }
    if (to === TaskStatus.PLANNING) {
      // 新计划不能继承旧版本的批准或验收结果。
      next.planRevision += 1
      delete next.planDigest
      next.approval = { approved: false, revision: null, approvedAt: null }
      next.review = { result: null, round: 0 }
    }
    if (to === TaskStatus.REVIEWING) next.review = { result: null, round: task.review.round + 1 }
    if (to === TaskStatus.PASSED) next.review = { ...task.review, result: ReviewResult.PASS }
    if (to === TaskStatus.FAILED) next.review = { ...task.review, result: ReviewResult.FAIL }
    if (to === TaskStatus.BLOCKED) next.review = { ...task.review, result: ReviewResult.BLOCKED }
    const checked = taskSchema.parse(next)
    await this.store.write(checked)
    if (to === TaskStatus.ARCHIVED) await this.store.clearCurrentId()
    return checked
  }
}

/** 只验证模板中的可检查字段，具体内容是否合理由规划和验收角色判断。 */
function validatePlan(prd: string, plan: string): string[] {
  const entries = [...prd.matchAll(/^[ \t]*-[ \t]*(AC-\d+)[ \t]*[：:](.*)$/gm)]
  const ids = entries.map(match => match[1]!)
  if (!ids.length || entries.some(match => !match[2]?.trim()) || new Set(ids).size !== ids.length) {
    throw new Error("prd.md 需要不重复且有内容的验收项，例如 - AC-01：可观察行为")
  }
  const covered = new Set<string>()
  const steps = plan.split(/^##[ \t]+T\d+[ \t]*[：:]/m).slice(1)
  for (const step of steps) {
    const links = step.match(/^-[ \t]*对应验收[：:](.*)$/m)?.[1]?.match(/AC-\d+/g)
    if (!step.split("\n")[0]?.trim() || !links || links.some(id => !ids.includes(id)) ||
        !/^-[ \t]*修改范围[：:][ \t]*\S/m.test(step) || !/^-[ \t]*验证方式[：:][ \t]*\S/m.test(step)) {
      throw new Error("implement.md 每个步骤需填写标题、对应验收、修改范围和验证方式")
    }
    links.forEach(id => covered.add(id))
  }
  if (covered.size !== ids.length) throw new Error("implement.md 中的 T 步骤必须覆盖全部验收项")
  return ids
}

/** 只认最后一段的计划版本与验收轮次，防止复用历史结论。 */
function latestRound(text: string | null, revision: number, round: number): string {
  const sections = (text ?? "").split(/^##[ \t]+/m)
  const [heading, ...body] = sections.at(-1)!.split("\n")
  return sections.length > 1 && heading?.trim() === `v${revision} 第 ${round} 轮` ? body.join("\n") : ""
}

function validateReport(report: string, ids: string[]) {
  const conclusions = [...report.matchAll(/^结论[：:](.*)$/gm)]
  if (conclusions.length !== 1 || conclusions[0]?.[1]?.trim() !== ReviewResult.PASS) {
    throw new Error("check.md 缺少当前版本、本轮的独立 PASS 结论")
  }
  const rows = report.split("\n").map(line => line.trim().split("|").map(cell => cell.trim()))
    .filter(row => row[1]?.startsWith("AC-"))
  const passed = new Set(rows.filter(row => row[2] === ReviewResult.PASS && row[3]).map(row => row[1]))
  if (rows.length !== ids.length || ids.some(id => !passed.has(id))) {
    throw new Error("check.md 需要逐项 PASS 和非空验收证据")
  }
}
