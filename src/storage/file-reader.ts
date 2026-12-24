// Storage（存储适配层）：把业务项目中的 .devrelay 文件转换为 Core 可读取的数据。
// 这里只负责磁盘路径和读取，不负责决定任务能否开始、批准或完成。
import { readFile, stat } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import type { ProjectReader } from '../core/project-status.js'
import { taskId } from '../core/task/schema.js'

// Node 的 ENOENT 表示文件或目录不存在；不存在是预期分支，其他错误必须继续抛出。
function missing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

// 创建一个面向 .devrelay 目录的 ProjectReader 实现。
export function fileReader(root: string): ProjectReader {
  // root 是业务项目根目录，不是 DevRelay 源码目录。
  const dir = resolve(root, '.devrelay')
  return {
    // 判断 .devrelay 是否存在且确实是目录。
    async hasWorkspace() {
      try {
        if (!(await stat(dir)).isDirectory()) throw new Error(`${dir} 不是目录`)
        return true
      } catch (error) {
        if (missing(error)) return false
        throw error
      }
    },
    // 读取当前活动任务指针；没有指针文件代表空闲。
    async readPointer() {
      try {
        return await readFile(join(dir, '.current-task'), 'utf8')
      } catch (error) {
        if (missing(error)) return null
        throw error
      }
    },
    // 读取任务 JSON。ID 先经过校验，再拼接路径，防止路径穿越。
    async readTask(id) {
      const path = join(dir, 'tasks', taskId.parse(id), 'task.json')
      return JSON.parse(await readFile(path, 'utf8'))
    },
  }
}
