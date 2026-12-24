// Core（核心业务层）：只包含与终端和文件系统无关的业务判断。
// 未来增加 Web 页面或本地 API 时，应优先复用这里的逻辑，而不是复制一份规则。
import { TaskStatus } from './task/enums.js'
import type { TaskStore } from '../storage/task-store.js'
import { taskId, taskSummary, type ProjectStatus } from './task/schema.js'

// 摘要查询只需要存储层的三个读取方法。
export type ProjectReader = Pick<TaskStore, "hasWorkspace" | "readCurrentId" | "readTask">

// 计算项目当前状态：未初始化、已初始化但空闲，或存在活动任务。
export async function getStatus(reader: ProjectReader): Promise<ProjectStatus> {
  // 没有 .devrelay 目录，说明目标业务项目尚未安装 DevRelay。
  if (!(await reader.hasWorkspace())) return { state: 'not_initialized', current: null }

  // 没有 .current-task 指针时，工作区存在但没有活动任务。
  const pointer = await reader.readCurrentId()
  if (pointer === null) return { state: 'idle', current: null }

  // 任务指针必须符合安全的任务 ID 格式，避免路径穿越。
  const id = taskId.parse(pointer.trim())
  // 只返回任务摘要，完整批准信息和验收材料由 TaskService 负责。
  const current = taskSummary.parse(await reader.readTask(id))

  // 指针、任务自身 ID 和归档状态必须保持一致。
  if (current.id !== id || current.status === TaskStatus.ARCHIVED) {
    throw new Error(`活动指针与任务不一致或任务已归档：${id}`)
  }
  return { state: 'active', current }
}
