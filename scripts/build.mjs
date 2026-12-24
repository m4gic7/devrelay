import { build } from 'esbuild'
import { readFile, readdir } from 'node:fs/promises'

// 从同一套 Markdown 构建默认模板，单文件 CLI 离开源码目录也能创建任务。
const templates = new URL("../.devrelay/templates/", import.meta.url)
const defaults = {}
for (const name of await readdir(templates)) {
  if (name.endsWith(".md")) defaults[name] = await readFile(new URL(name, templates), "utf8")
}

await build({
  entryPoints: ['src/cli.ts'],
  bundle: true,
  define: { __DEVRELAY_TEMPLATES__: JSON.stringify(defaults) },
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'dist/devrelay.mjs',
  // Commander loads Node built-ins with CommonJS require.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
})
