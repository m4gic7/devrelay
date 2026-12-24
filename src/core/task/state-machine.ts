// 任务状态机：集中定义允许的状态流转，CLI 和未来页面共用。
import { TaskStatus } from './enums.js'

// 键为当前状态，值为允许直接到达的状态。归档后没有后继状态。
const transitions: Record<TaskStatus, readonly TaskStatus[]> = {
  [TaskStatus.PLANNING]: [TaskStatus.PENDING_APPROVAL],
  [TaskStatus.PENDING_APPROVAL]: [TaskStatus.APPROVED, TaskStatus.PLANNING],
  [TaskStatus.APPROVED]: [TaskStatus.IMPLEMENTING, TaskStatus.PLANNING],
  [TaskStatus.IMPLEMENTING]: [TaskStatus.REVIEWING, TaskStatus.PLANNING],
  [TaskStatus.REVIEWING]: [TaskStatus.PASSED, TaskStatus.FAILED, TaskStatus.BLOCKED, TaskStatus.PLANNING],
  [TaskStatus.PASSED]: [TaskStatus.COMPLETED, TaskStatus.PLANNING],
  [TaskStatus.FAILED]: [TaskStatus.IMPLEMENTING, TaskStatus.PLANNING],
  [TaskStatus.BLOCKED]: [TaskStatus.REVIEWING, TaskStatus.PLANNING],
  [TaskStatus.COMPLETED]: [TaskStatus.ARCHIVED],
  [TaskStatus.ARCHIVED]: [],
}

/** 写入前校验状态流转，非法流转直接中止。 */
export function assertTransition(from: TaskStatus, to: TaskStatus): void {
  if (!transitions[from].includes(to)) {
    throw new Error(`不允许任务状态从 ${from} 变更为 ${to}`)
  }
}
