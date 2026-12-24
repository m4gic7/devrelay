// 任务领域模型：定义任务文件的完整结构与运行时校验。
import { z } from 'zod'
import { ReviewResult, TaskComplexity, taskStatus } from './enums.js'

// 任务 ID 同时用于校验和目录名。
export const taskId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, '任务 ID 只能包含字母、数字、下划线和短横线')

/** 完整的持久化结构；写入任务时不能用下方的只读摘要替代。 */
export const taskSchema = z.object({
  version: z.literal(1),
  id: taskId,
  title: z.string().trim().min(1),
  status: taskStatus,
  complexity: z.enum(TaskComplexity),
  // 提交时固定计划内容。旧记录仍可读取，但缺少摘要时须重新规划。
  planDigest: z.string().optional(),
  // 重新规划时递增，旧版本的批准不能沿用。
  planRevision: z.number().int().positive(),
  approval: z.object({
    approved: z.boolean(),
    revision: z.number().int().positive().nullable(),
    approvedAt: z.string().datetime().nullable(),
  }),
  review: z.object({
    // 未产生验收结论时为 null；每次进入验收阶段都会累计轮次。
    result: z.enum(ReviewResult).nullable(),
    round: z.number().int().nonnegative(),
  }),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})
export type Task = z.infer<typeof taskSchema>

// 状态查询使用的轻量任务摘要，完整任务仍由 taskSchema 校验。
export const taskSummary = taskSchema.pick({
  version: true,
  id: true,
  title: true,
  status: true,
})
export type TaskSummary = z.infer<typeof taskSummary>

// 项目状态是 Core 对 CLI、未来 API 暴露的统一返回结构。
export type ProjectStatus =
  | { state: 'not_initialized' | 'idle'; current: null }
  | { state: 'active'; current: TaskSummary }
