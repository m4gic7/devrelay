import { expect, it } from 'vitest'
import { getStatus, type ProjectReader } from '../src/core/project-status.js'
import { TaskStatus } from '../src/core/task/enums.js'
import { fileTaskStore } from '../src/storage/task-store.js'

const task = { version: 1, id: 'demo', title: '示例', status: TaskStatus.PLANNING }
const reader: ProjectReader = {
  hasWorkspace: async () => true,
  readCurrentId: async () => 'demo\n',
  readTask: async () => task,
}

it('未安装时不创建工作区', async () => {
  expect(await getStatus(fileTaskStore('tests/absent-project'))).toEqual({ state: 'not_initialized', current: null })
})

it('区分空闲和未安装', async () => {
  expect(await getStatus({ ...reader, readCurrentId: async () => null })).toEqual({ state: 'idle', current: null })
})

it('只返回活动任务摘要', async () => {
  const result = await getStatus({ ...reader, readTask: async () => ({ ...task, extra: true }) })
  expect(result).toEqual({ state: 'active', current: task })
})

it.each(['../outside', '', '/tmp'])('拒绝非法指针 %s', async value => {
  await expect(getStatus({ ...reader, readCurrentId: async () => value })).rejects.toThrow()
})

it.each([{ id: 'other' }, { status: TaskStatus.ARCHIVED }, { status: 'unknown' }])('拒绝不一致的任务 %j', async patch => {
  await expect(getStatus({ ...reader, readTask: async () => ({ ...task, ...patch }) })).rejects.toThrow()
})
