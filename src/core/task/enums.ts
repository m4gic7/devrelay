import { z } from 'zod'

/** 规划时用复杂度决定是否需要调研和架构设计。 */
export const TaskComplexity = { SIMPLE: 'simple', NORMAL: 'normal', COMPLEX: 'complex' } as const
export type TaskComplexity = typeof TaskComplexity[keyof typeof TaskComplexity]

/** 任务生命周期。右侧字符串是任务文件和 CLI 的持久化格式，修改时须考虑旧数据。 */
export const TaskStatus = {
  /** 整理需求、验收标准和实施计划。 */
  PLANNING: 'planning',
  /** 计划已提交，尚未获得用户批准。 */
  PENDING_APPROVAL: 'pending_approval',
  /** 当前版本已获批准，尚未开始实施。 */
  APPROVED: 'approved',
  /** 正在实施或针对验收问题返工。 */
  IMPLEMENTING: 'implementing',
  /** 等待独立验收结论。 */
  REVIEWING: 'reviewing',
  /** 验收通过，尚未完成收尾。 */
  PASSED: 'passed',
  /** 已确认存在需要修复的缺陷。 */
  FAILED: 'failed',
  /** 验收缺少必要证据，暂时无法判定。 */
  BLOCKED: 'blocked',
  /** 已完成收尾，仍可作为当前任务查看。 */
  COMPLETED: 'completed',
  /** 只读历史，不可再设为当前任务。 */
  ARCHIVED: 'archived',
} as const

// 从同一份枚举生成运行时校验和编译期类型，不再手写第二份状态列表。
export const taskStatus = z.enum(TaskStatus)
export type TaskStatus = z.infer<typeof taskStatus>

/** 验收报告的结论使用大写，与任务生命周期状态分开保存。 */
export const ReviewResult = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  BLOCKED: 'BLOCKED',
} as const
