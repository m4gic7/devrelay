import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

// 只分发列出的资源，避免打包本地任务、个人配置或其他项目技能。
const files = [
  'AGENTS.md', '.devrelay/workflow.md',
  ...['plan', 'research', 'architect', 'implement', 'check'].map(role => `.codex/agents/relay-${role}.toml`),
  ...['start', 'brainstorm', 'continue', 'finish', 'init-spec', 'update-spec'].map(skill => `.agents/skills/relay-${skill}/SKILL.md`),
  ...['prd', 'research', 'design', 'implement', 'check'].map(name => `.devrelay/templates/${name}.md`),
]
const assets = {}
for (const file of files) {
  assets[file] = await readFile(new URL(`../${file}`, import.meta.url), 'utf8')
}
// 安装时只分发空白规范，不能把本仓库已经确认的规则带到其他项目。
for (const name of ['index.md', 'common.md']) {
  assets[`.devrelay/spec/${name}`] = await readFile(new URL(`../templates/spec/${name}`, import.meta.url), 'utf8')
}
// 业务项目无需安装源码工程的开发依赖。
assets['AGENTS.md'] = assets['AGENTS.md'].replaceAll('npm run --silent dev --', 'node .devrelay/scripts/devrelay.mjs')

await build({
  entryPoints: ['src/cli.ts'],
  bundle: true,
  define: { __DEVRELAY_ASSETS__: JSON.stringify(assets) },
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'dist/devrelay.mjs',
  // Commander loads Node built-ins with CommonJS require.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
})
