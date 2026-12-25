import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'

const cli = resolve('dist/devrelay.mjs')
const manifest = '.devrelay/install.json'
const runtime = '.devrelay/scripts/devrelay.mjs'
const workflow = '.devrelay/workflow.md'
const template = '.devrelay/templates/prd.md'
let root: string
const file = (name: string) => join(root, name)
const read = (name: string) => readFileSync(file(name), 'utf8')
const write = (name: string, text: string) => writeFileSync(file(name), text)
const hash = (content: string) => createHash('sha256').update(content).digest('hex')

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'devrelay-update-')) })
afterEach(() => rmSync(root, { recursive: true }))

function run(...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' })
}

function ok(...args: string[]) {
  const result = run(...args)
  expect(result.status, result.stderr).toBe(0)
  return JSON.parse(result.stdout)
}

function snapshot() {
  return readdirSync(root, { recursive: true, encoding: 'utf8' }).sort().map(name => {
    const info = lstatSync(file(name))
    return [name, info.mtimeMs, info.isFile() ? hash(read(name)) : null]
  })
}

function rejected(reason: string) {
  const before = snapshot()
  for (const args of [[], ['--dry-run']]) {
    const result = run('update', ...args)
    expect(result.status).toBeGreaterThan(0)
    expect(result.stderr).toContain(reason)
    expect(snapshot()).toEqual(before)
  }
}

it('查询清单版本和调用方版本，不写入目标，旧安装只接纳相同资源', () => {
  ok('init')
  const version = run('--version').stdout.trim()
  const data = JSON.parse(read(manifest))
  expect(data.version).toBe(version)
  expect(data.files[runtime]).toBe(hash(read(runtime)))
  expect(data.files['.devrelay/spec/common.md']).toBeUndefined()
  write(manifest, JSON.stringify({ ...data, version: '0.0.1' }))
  const before = snapshot()
  expect(ok('version', '-C', root)).toMatchObject({ cliVersion: version, installedVersion: '0.0.1' })
  expect(snapshot()).toEqual(before)
  rmSync(file(manifest))
  expect(ok('version').installedVersion).toBeNull()
  const original = read(workflow)
  write(workflow, '旧版或定制')
  rejected(workflow)
  write(workflow, original)
  expect(ok('update').created).toEqual([manifest])
  expect(ok('version').installedVersion).toBe(version)
})

it('同版本按摘要升级，保留入口前后内容和项目数据，预览和执行一致，重复运行不写入', () => {
  ok('init')
  const task = ok('task', 'create', '保留任务')
  const spec = '.devrelay/spec/common.md'
  write(spec, '定制规范')
  const preserved = [spec, '.devrelay/.current-task', `.devrelay/tasks/${task.id}/task.json`]
  const values = preserved.map(read)
  const data = JSON.parse(read(manifest))
  const original = read(workflow)
  const entry = read('AGENTS.md')
  for (const name of [runtime, workflow]) {
    write(name, read(name) + '\n// old')
    data.files[name] = hash(read(name))
  }
  const old = entry.trimEnd().replace('# DevRelay', '# OLD')
  data.files['AGENTS.md'] = hash(old)
  write('AGENTS.md', '前言\n' + old + '\n后记')
  write(manifest, JSON.stringify(data))
  rmSync(file(template))
  const before = snapshot()
  const preview = ok('update', root, '--dry-run')
  expect(snapshot()).toEqual(before)
  expect(preview.created).toEqual([template])
  expect(preview.updated.sort()).toEqual([workflow, runtime, 'AGENTS.md', manifest].sort())
  expect(ok('update', '-C', root).updated.sort()).toEqual(preview.updated)
  expect(read(workflow)).toBe(original)
  expect(read(runtime)).toBe(readFileSync(cli, 'utf8'))
  expect(read('AGENTS.md')).toBe('前言\n' + entry + '后记')
  expect(preserved.map(read)).toEqual(values)
  const after = snapshot()
  expect(ok('update')).toMatchObject({ created: [], updated: [] })
  expect(snapshot()).toEqual(after)
})

it('未安装、清单损坏、定制冲突、入口标记异常和符号链接均拒绝整批写入', () => {
  rejected('未检测到')
  ok('init')
  rmSync(file(template))
  const data = read(manifest)
  write(manifest, '{}')
  rejected(manifest)
  write(manifest, data)
  const entry = read('AGENTS.md')
  write('AGENTS.md', entry + entry)
  rejected('AGENTS.md')
  write('AGENTS.md', entry.replace('# DevRelay', '# 定制'))
  rejected('AGENTS.md')
  write('AGENTS.md', entry)
  write(workflow, '定制')
  rejected(workflow)
  rmSync(file(workflow))
  symlinkSync(file('AGENTS.md'), file(workflow))
  rejected(workflow)
  rmSync(file(workflow))
  rmSync(file('.codex/agents'), { recursive: true })
  symlinkSync(file('.devrelay/templates'), file('.codex/agents'), 'dir')
  rejected('.codex/agents')
})
