import { createHash, randomUUID } from 'node:crypto'
import { lstat, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import pkg from '../package.json' with { type: 'json' }

export const manifestName = '.devrelay/install.json'
export const runtime = '.devrelay/scripts/devrelay.mjs'
export const begin = '<!-- devrelay:start -->'
export const end = '<!-- devrelay:end -->'

const schema = z.strictObject({
  format: z.literal(1),
  version: z.string().trim().min(1),
  files: z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/))
    .refine(files => !!files[runtime] && !!files['AGENTS.md']),
})

/** 仅缺失路径视作可补齐，权限等异常直接中止。 */
export async function inspect(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** 自上而下预检目录，不跟随项目内的符号链接。 */
export async function checkDirectories(root: string, dirs: Set<string>) {
  for (const dir of dirs) {
    const info = await inspect(join(root, dir))
    if (info && !info.isDirectory()) throw new Error(`目标不是普通目录或为符号链接：${dir}`)
  }
}

/** 清单只提供旧内容的摘要，永不作为写入路径来源。 */
export async function readManifest(root: string) {
  const path = join(root, manifestName)
  const info = await inspect(path)
  if (!info) return null
  if (!info.isFile()) throw new Error(`${manifestName} 不是普通文件`)
  const text = await readFile(path, 'utf8')
  try {
    return schema.parse(JSON.parse(text))
  } catch {
    throw new Error(`${manifestName} 已损坏或格式不兼容`)
  }
}

/** 查询不执行目标项目脚本，不尝试推断旧安装的版本。 */
export async function projectVersion(target: string) {
  if (!target.trim()) throw new Error('目标目录不能为空')
  const root = resolve(target)
  await checkDirectories(root, new Set(['.', '.devrelay']))
  const manifest = await readManifest(root)
  return { project: root, cliVersion: pkg.version, installedVersion: manifest?.version ?? null }
}

/** 入口摘要只包含两个标记及其中的内容。 */
export function digest(content: string) {
  return createHash('sha256').update(content).digest('hex')
}

/** 返回唯一且有序的入口区块，拒绝部分缺失或重复的标记。 */
export function entryBlock(text: string) {
  const start = text.indexOf(begin)
  const finish = text.indexOf(end)
  if (start < 0 || finish < start || start !== text.lastIndexOf(begin) || finish !== text.lastIndexOf(end)) {
    throw new Error('AGENTS.md 托管标记缺失、重复或顺序异常')
  }
  return text.slice(start, finish + end.length)
}

/** 同目录临时写入再替换，保留原文件权限。 */
export async function replaceFile(path: string, content: string) {
  const temp = path + '.' + randomUUID() + '.tmp'
  const info = await lstat(path)
  if (!info.isFile()) throw new Error(`目标不是普通文件：${path}`)
  await writeFile(temp, content, { flag: 'wx', mode: info.mode & 0o777 })
  try {
    await rename(temp, path)
  } catch (error) {
    await unlink(temp)
    throw error
  }
}
