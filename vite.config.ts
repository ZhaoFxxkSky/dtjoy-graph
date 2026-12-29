import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { posix, resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { project, sourceAliases, sources } from './scripts/source-entries.ts'

// pnpm runs a package script from its own directory. Its exports define the JS entry names.
const cwd = process.cwd()
const pkg = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8'))
const compat = pkg.name === 'dtjoy-graph'
const file = (path: string) => readFileSync(resolve(project, path), 'utf8')
const entries: Record<string, string> = {}
for (const [subpath, target] of Object.entries(pkg.exports) as [string, string | { default: string }][]) {
  if (typeof target === 'string' || !target.default.endsWith('.js')) continue
  const specifier = pkg.name + subpath.slice(1)
  const input = sources.get(specifier)
  if (!input) throw new Error('Missing source path for ' + specifier)
  entries[target.default.slice('./dist/'.length, -3)] = input
}

function assets(): Plugin {
  return {
    name: 'dtjoy-graph:assets',
    generateBundle() {
      const emit = (fileName: string, source: string) => this.emitFile({ type:'asset', fileName, source })
      if (!compat) {
        emit('LICENSE', file('LICENSE'))
        emit('THIRD_PARTY_NOTICES.md', file('THIRD_PARTY_NOTICES.md'))
      }
      for (const [key, value] of Object.entries(pkg.exports) as [string, { default?: string; types: string }][]) {
        if (!key.endsWith('.css') || !value.default) continue
        const name = value.default.slice('./dist/'.length)
        const local = (path:string) => readFileSync(resolve(cwd, 'src', path), 'utf8')
        let css: string
        if (key.endsWith('/styles.css')) css = compat ? file('packages/react/src/styles.css') : local('styles.css')
        else {
          // The published framework CSS remains self-contained. No URL to another package is needed.
          css = compat || pkg.name === '@dtjoy-graph/core'
            ? file('packages/core/src/workspace.css')
            : readFileSync(createRequire(resolve(cwd, 'package.json')).resolve('@dtjoy-graph/core/workspace.css'), 'utf8')
          if (pkg.name === '@dtjoy-graph/vue' || name.startsWith('vue/')) {
            css += '\n' + (compat ? file('packages/vue/src/workspace.css') : local('workspace.css'))
          }
        }
        emit(name, css)
        emit(value.types.slice('./dist/'.length), 'export {}\n')
      }
    },
  }
}

/**
 * 布局 worker 的地址写回最朴素的样子：base 设成 './' 时 Vite 产出的是套了两层的
 * new URL(new URL("../layout/worker.js", import.meta.url).href, "" + import.meta.url)，
 * 用的人的打包器（webpack、Parcel、Rollup 的插件……）只认 new Worker(new URL('字面量', import.meta.url))。
 * 换不掉就让构建失败，免得悄悄退回主线程
 */
function plainWorkerUrl(): Plugin {
  const NESTED = /new URL\(\s*\/\* @vite-ignore \*\/\s*new URL\(("[^"]+"), import\.meta\.url\)\.href,\s*"" \+ import\.meta\.url\s*\)/g
  return {
    name: 'dtjoy-graph:plain-worker-url',
    renderChunk(code, chunk) {
      if (!code.includes('new Worker(')) return null
      const out = code.replace(NESTED, 'new URL($1, import.meta.url)')
        .replace('new Worker(new URL("layout/worker.js"', 'new Worker(new URL("./layout/worker.js"')
      const path = posix.relative(posix.dirname(chunk.fileName), 'layout/worker.js')
      const url = path.startsWith('.') ? path : './' + path
      if (!out.includes('new Worker(new URL("' + url + '", import.meta.url)')) {
        this.error('Expected worker path ' + url + ' in ' + chunk.fileName + ', found ' + out.match(/new Worker.{0,160}/)?.[0])
      }
      return { code: out, map: null }
    },
  }
}

export default defineConfig({
  publicDir: false,
  // 产物里的路径都相对 import.meta.url（布局 worker 的地址），不写死成站点根下的 /assets/
  base: './',
  resolve: { alias: compat ? sourceAliases : [] },
  plugins: [assets(), plainWorkerUrl()],
  // 布局的 Web Worker（packages/core/src/layout/worker.ts）：单独打成一个 ESM 文件，d3-force 打在里面，不再引别的文件。
  // 用的人的打包器看到 new Worker(new URL('../layout/worker.js', import.meta.url)) 时把它当一个文件拷走（或再打一遍）就行
  worker: {
    format: 'es',
    rolldownOptions: {
      output: {
        entryFileNames: 'layout/worker.js',
        banner: '/*!\n' + file('THIRD_PARTY_NOTICES.md') + '\n*/',
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2023',
    minify: 'oxc',
    sourcemap: false,
    lib: {
      entry: entries,
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
    },
    rolldownOptions: {
      external: id => /^(three|d3-force|@kgdiff\/[^/]+|react|react-dom|vue)(\/.*)?$/.test(id) ||
        (!compat && /^@dtjoy-graph\//.test(id)),
      output: {
        // Shared modules are imported from multiple entries. Keep their URLs short.
        chunkFileNames: 'chunks/[hash].js',
      },
    },
  },
})
