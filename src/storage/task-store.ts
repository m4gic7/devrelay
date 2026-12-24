// 任务文件存储：负责 .devrelay/tasks 和当前任务指针的读写。
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { taskSchema, type Task } from '../core/task/schema.js'

/** 任务数据和活动指针分别保存，切换任务不必重写任务文件。 */
export interface TaskStore {
  list(): Promise<Task[]>
  read(id: string): Promise<Task>
  write(task: Task): Promise<void>
  createDocuments(id: string): Promise<void>
  readCurrentId(): Promise<string | null>
  writeCurrentId(id: string): Promise<void>
  clearCurrentId(): Promise<void>
}

export function fileTaskStore(root: string): TaskStore {
  const base = resolve(root, '.devrelay')
  const tasksDir = join(base, 'tasks')
  const taskPath = (id: string) => join(tasksDir, id, 'task.json')

  return {
    // 按创建时间倒序展示，跳过无法解析为任务的条目。
    async list() {
      const { readdir } = await import('node:fs/promises')
      let entries: string[] = []
      try { entries = await readdir(tasksDir) } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw e
      }
      const result: Task[] = []
      for (const id of entries) {
        try { result.push(taskSchema.parse(JSON.parse(await readFile(taskPath(id), 'utf8')))) } catch { /* 忽略非任务目录 */ }
      }
      return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    async read(id) { return taskSchema.parse(JSON.parse(await readFile(taskPath(id), 'utf8'))) },
    async write(task) {
      const dir = join(tasksDir, task.id)
      await mkdir(dir, { recursive: true })
      // 在同一目录写完临时文件后再替换，避免读到半份 JSON。
      const tmp = join(dir, 'task.json.tmp')
      await writeFile(tmp, JSON.stringify(task, null, 2) + '\n', 'utf8')
      await rename(tmp, taskPath(task.id))
    },
    async createDocuments(id) {
      const dir = join(tasksDir, id)
      await mkdir(dir, { recursive: true })
      // 使用 wx 独占创建，保留已经填写的需求和实施计划。
      const templates = [
        ['prd.md', '# 需求文档\n\n## 原始需求\n\n## 目标\n\n## 验收标准\n\n- AC-01：\n'],
        ['implement.md', '# 实施计划\n\n## T01：\n\n- 对应验收：AC-01\n- 修改范围：\n- 验证方式：\n'],
        ['context.json', '{}\n'],
      ] as const
      for (const [name, content] of templates) {
        try { await writeFile(join(dir, name), content, { encoding: 'utf8', flag: 'wx' }) } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
        }
      }
    },
    async readCurrentId() {
      try { return (await readFile(join(base, '.current-task'), 'utf8')).trim() || null }
      catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e }
    },
    async writeCurrentId(id) { await mkdir(base, { recursive: true }); await writeFile(join(base, '.current-task'), id + '\n', 'utf8') },
    // 归档只清理活动指针，不删除历史文档。
    async clearCurrentId() {
      const { unlink } = await import('node:fs/promises')
      try { await unlink(join(base, '.current-task')) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
    },
  }
}
