import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pkg from '../package.json' with { type: 'json' }
import { begin, checkDirectories, digest, end, entryBlock, inspect, manifestName, readManifest, replaceFile, runtime } from './update.js'

// 构建时注入与任务模板共用的资源清单。安装后的 CLI 也可独立初始化其他项目。
declare const __DEVRELAY_ASSETS__: Record<string, string>

/** 初始化和升级共用资源白名单与预检，只有升级允许替换匹配旧摘要的内容。 */
export async function initProject(target: string, action: 'init' | 'update' = 'init', dryRun = false) {
  if (!target.trim()) throw new Error('目标目录不能为空')
  const root = resolve(target)
  if (typeof __DEVRELAY_ASSETS__ === 'undefined') {
    // tsx 开发入口也走本次构建的产物，不能把 TypeScript 源码当作运行脚本复制。
    const repo = fileURLToPath(new URL('../', import.meta.url))
    execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo })
    const args = ['dist/devrelay.mjs', action, root]
    if (dryRun) args.push('--dry-run')
    return JSON.parse(execFileSync(process.execPath, args, { cwd: repo, encoding: 'utf8' }))
  }

  const updating = action === 'update'
  const files = new Map(Object.entries(__DEVRELAY_ASSETS__))
  files.set(runtime, await readFile(fileURLToPath(import.meta.url), 'utf8'))
  const entry = `${begin}\n${files.get('AGENTS.md')!.trimEnd()}\n${end}`
  files.set('AGENTS.md', entry + '\n')

  const dirs = new Set(['.', '.devrelay'])
  if (!updating) dirs.add('.devrelay/tasks')
  const hashes: Record<string, string> = {}
  for (const [name, content] of files) {
    if (name.startsWith('.devrelay/spec/')) {
      if (updating) {
        files.delete(name)
        continue
      }
    } else {
      hashes[name] = digest(name === 'AGENTS.md' ? entry : content)
    }
    const parts = name.split('/')
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'))
  }
  await checkDirectories(root, dirs)
  const previous = await readManifest(root)
  if (updating && !previous && !(await inspect(join(root, runtime)))?.isFile()) {
    throw new Error('未检测到 DevRelay 安装，请先运行 init')
  }
  // 最后更新清单。中断后重试时，已写成目标内容的文件直接跳过。
  const manifest = { format: 1, version: pkg.version, files: hashes }
  files.set(manifestName, JSON.stringify(manifest, null, 2) + '\n')

  const created: string[] = []
  const unchanged: string[] = []
  const conflicts: string[] = []
  const updated: string[] = []
  const merged: string[] = []
  for (const [name, content] of files) {
    const path = join(root, name)
    const info = await inspect(path)
    if (!info) {
      created.push(name)
      continue
    }
    if (!info.isFile()) {
      conflicts.push(name)
      continue
    }
    if (name.startsWith('.devrelay/spec/')) {
      unchanged.push(name)
      continue
    }
    const existing = await readFile(path, 'utf8')
    if (existing === content) {
      unchanged.push(name)
      continue
    }
    let managed = existing
    if (name === 'AGENTS.md') {
      if (!updating && !existing.includes(begin) && !existing.includes(end)) {
        files.set(name, existing + (existing.length ? '\n\n' : '') + content)
        merged.push(name)
        continue
      }
      managed = entryBlock(existing)
      if (managed === entry) {
        unchanged.push(name)
        continue
      }
      files.set(name, existing.replace(managed, () => entry))
    }
    if (updating && (name === manifestName || previous?.files[name] === digest(managed))) {
      updated.push(name)
    } else {
      conflicts.push(name)
    }
  }
  if (conflicts.length) throw new Error(`以下文件存在冲突，本次未写入：${conflicts.join('、')}`)

  if (!dryRun) {
    for (const dir of dirs) await mkdir(join(root, dir), { recursive: true })
    for (const [name, content] of files) {
      const path = join(root, name)
      if (created.includes(name)) {
        await writeFile(path, content, { flag: 'wx', mode: name === runtime ? 0o755 : 0o644 })
      } else if (updated.includes(name) || merged.includes(name)) {
        await replaceFile(path, content)
      }
    }
  }
  return { project: root, created, merged, unchanged, ...(updating ? { updated, dryRun } : {}) }
}
