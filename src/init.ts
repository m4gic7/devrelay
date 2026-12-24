import { execFileSync } from 'node:child_process'
import { appendFile, lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// 构建时注入与任务模板共用的资源清单。安装后的 CLI 也可独立初始化其他项目。
declare const __DEVRELAY_ASSETS__: Record<string, string>
const runtime = '.devrelay/scripts/devrelay.mjs'
const begin = '<!-- devrelay:start -->'
const end = '<!-- devrelay:end -->'

/** 只把缺失的路径视为可创建；保留权限错误和其他文件系统错误。 */
async function inspect(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** 先预检目录和文件，再创建缺失资源。用户已有的入口只追加一次。 */
export async function initProject(target: string) {
  if (!target.trim()) throw new Error('目标目录不能为空')
  const root = resolve(target)
  if (typeof __DEVRELAY_ASSETS__ === 'undefined') {
    // tsx 开发入口也走本次构建的产物，不能把 TypeScript 源码当作运行脚本复制。
    const repo = fileURLToPath(new URL('../', import.meta.url))
    execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo })
    const output = execFileSync(process.execPath, ['dist/devrelay.mjs', 'init', root], { cwd: repo, encoding: 'utf8' })
    return JSON.parse(output)
  }

  const files = new Map(Object.entries(__DEVRELAY_ASSETS__))
  files.set(runtime, await readFile(fileURLToPath(import.meta.url), 'utf8'))
  const entry = `${begin}\n${files.get('AGENTS.md')!.trimEnd()}\n${end}\n`
  files.set('AGENTS.md', entry)

  // 自上而下检查每一层父目录，避免通过项目内的符号链接写入项目外部。
  const dirs = new Set(['.', '.devrelay', '.devrelay/tasks', '.devrelay/spec'])
  for (const file of files.keys()) {
    const parts = file.split('/')
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'))
  }
  for (const dir of dirs) {
    const info = await inspect(join(root, dir))
    if (info && !info.isDirectory()) throw new Error(`目标不是普通目录或为符号链接：${dir}`)
  }

  const created: string[] = []
  const unchanged: string[] = []
  const conflicts: string[] = []
  let append = ''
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
    // Spec 属于业务项目，初始化只补缺失文件，不比较或覆盖已维护的规范。
    if (name.startsWith('.devrelay/spec/')) {
      unchanged.push(name)
      continue
    }
    const existing = await readFile(path, 'utf8')
    if (existing === content) {
      unchanged.push(name)
    } else if (name === 'AGENTS.md' && !existing.includes(begin) && !existing.includes(end)) {
      append = (existing.length ? '\n\n' : '') + entry
    } else if (name === 'AGENTS.md' && existing.includes(entry.trimEnd()) &&
        existing.split(begin).length === 2 && existing.split(end).length === 2) {
      unchanged.push(name)
    } else {
      conflicts.push(name)
    }
  }
  if (conflicts.length) throw new Error(`以下文件存在冲突，本次未写入：${conflicts.join('、')}`)

  for (const dir of dirs) await mkdir(join(root, dir), { recursive: true })
  for (const name of created) {
    await writeFile(join(root, name), files.get(name)!, { flag: 'wx', mode: name === runtime ? 0o755 : 0o644 })
  }
  if (append) await appendFile(join(root, 'AGENTS.md'), append)
  return { project: root, created, merged: append ? ['AGENTS.md'] : [], unchanged }
}
