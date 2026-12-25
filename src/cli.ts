#!/usr/bin/env node
// CLI（命令行入口）：负责解析命令、组装依赖并输出结果。
import { Command } from 'commander'
import pkg from '../package.json' with { type: 'json' }
import { getStatus } from './core/project-status.js'
import { TaskStatus, TaskComplexity } from './core/task/enums.js'
import { TaskService } from './core/task/service.js'
import { fileTaskStore } from './storage/task-store.js'
import { projectVersion } from './update.js'
import { initProject } from './init.js'

const cli = new Command().name('devrelay').description('DevRelay · Codex 项目工作流').version(pkg.version)

// 默认安装到当前工作目录，显式指定目录时避免两个路径来源互相覆盖。
cli.command('init [path]')
  .description('初始化 Codex 工作流，保留已有文件并报告冲突')
  .option('-C, --project <path>', '目标项目根目录')
  .action(async (path: string | undefined, options: { project?: string }) => {
    if (path && options.project) throw new Error('请只提供一个目标目录')
    const result = await initProject(path ?? options.project ?? '.')
    console.log(JSON.stringify(result, null, 2))
  })

for (const action of ['update', 'version'] as const) {
  const command = cli.command(action + ' [path]')
    .description(action === 'update' ? '用当前脚本升级已安装的项目' : '查看当前脚本和项目安装版本')
    .option('-C, --project <path>', '目标项目根目录')
  if (action === 'update') command.option('--dry-run', '仅预览升级计划')
  command.action(async (path: string | undefined, options: { project?: string; dryRun?: boolean }) => {
    if (path !== undefined && options.project !== undefined) throw new Error('请只提供一个目标目录')
    const target = path ?? options.project ?? '.'
    const result = action === 'update'
      ? await initProject(target, action, options.dryRun)
      : await projectVersion(target)
    console.log(JSON.stringify(result, null, 2))
  })
}

// 只读查询项目状态。
cli.command('status')
  .description('只读查询项目状态和当前任务，输出 JSON')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async ({ project }: { project: string }) => {
    console.log(JSON.stringify(await getStatus(fileTaskStore(project)), null, 2))
  })

// 任务管理命令组：所有写入操作都经过 TaskService 的状态机。
const task = cli.command('task').description('创建、查询和流转 DevRelay 任务')
task.command('create <title>')
  .description('创建任务并设为当前任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .option('--complexity <level>', `任务复杂度：${Object.values(TaskComplexity).join('、')}`, TaskComplexity.NORMAL)
  .option('--switch', '已有当前任务时，明确切换到新任务')
  .action(async (title: string, options: { project: string; complexity: TaskComplexity; switch?: boolean }) => {
    const created = await new TaskService(fileTaskStore(options.project)).create(title, options.complexity, options.switch)
    console.log(JSON.stringify(created, null, 2))
  })

task.command('list')
  .description('列出任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async ({ project }: { project: string }) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).list(), null, 2))
  })

task.command('current')
  .description('查看当前任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async ({ project }: { project: string }) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).current(), null, 2))
  })

task.command('context <role>')
  .description('列出当前任务的公共资料和角色规范（implement 或 check）')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async (role: string, { project }: { project: string }) => {
    const items = await new TaskService(fileTaskStore(project)).context(role)
    console.log(JSON.stringify(items, null, 2))
  })

task.command('use <id>')
  .description('切换当前任务')
  .option('-C, --project <path>', '业务项目根目录', '.')
  .action(async (id: string, { project }: { project: string }) => {
    console.log(JSON.stringify(await new TaskService(fileTaskStore(project)).use(id), null, 2))
  })

// 命令名是对外接口，只在这里映射目标状态；是否允许流转由状态机判断。
const transitionCommands = [
  ['submit', TaskStatus.PENDING_APPROVAL, '提交计划等待批准'],
  ['approve', TaskStatus.APPROVED, '批准当前计划'],
  ['start', TaskStatus.IMPLEMENTING, '开始实施'],
  ['review', TaskStatus.REVIEWING, '进入验收'],
  ['pass', TaskStatus.PASSED, '验收通过'],
  ['fail', TaskStatus.FAILED, '验收失败'],
  ['block', TaskStatus.BLOCKED, '标记阻塞'],
  ['complete', TaskStatus.COMPLETED, '完成任务'],
  ['archive', TaskStatus.ARCHIVED, '归档任务'],
  ['replan', TaskStatus.PLANNING, '需求变化，重新规划'],
] as const

for (const [name, status, description] of transitionCommands) {
  task.command(name).description(description)
    .option('-C, --project <path>', '业务项目根目录', '.')
    .action(async ({ project }: { project: string }) => {
      const result = await new TaskService(fileTaskStore(project)).transition(status)
      console.log(JSON.stringify(result, null, 2))
    })
}

// 统一处理错误：输出中文原因并返回非零退出码。
try {
  await cli.parseAsync()
} catch (error) {
  console.error('devrelay:', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
