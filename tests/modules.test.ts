import config from '../tsconfig.paths.json'
import { describe, expect, it } from 'vitest'

// 守住几个入口的引入闭包：只画 3D 图的人不该被迫带上 kgdiff（和它的 WebAssembly），
// 不带渲染的入口不该带上 three。读源码、顺着相对引入一路走下去（import type 也算：类型也会把声明拉进来）。

const SOURCES = import.meta.glob<string>('../packages/*/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })
const ROOT = '../packages/core/src/'
const REACT = '../packages/react/src/'
const VUE = '../packages/vue/src/'
const aliases = new Map(Object.entries(config.compilerOptions.paths).map(([key, [file]]) => [key, '../'+file.slice(2)]))
const manifests = import.meta.glob<{ name: string, exports: Record<string, unknown>, dependencies?: Record<string,string> }>(
  ['../package.json', '../packages/*/package.json'], { import: 'default', eager: true },
)
const styles = import.meta.glob('../packages/*/src/**/*.css')
/** 效果页的源码：不在包里，单独看 */
const DEMO = import.meta.glob<string>([
  '../demo/src/**/*.{ts,tsx}', '!../demo/src/authorization.ts',
  '../examples/workspace/src/**/*.{ts,tsx}', '../examples/vue/src/**/*.ts',
], { query: '?raw', import: 'default', eager: true })

/** 去掉注释：注释里写的用法示例不算引入 */
function stripComments(code: string) {
  // 先去行注释：行注释里可能写着 @kgdiff/* 这样的字，先去块注释会把它当成块注释的开头
  return code.replace(/(^|\s)\/\/.*$/gm, '$1').replace(/\/\*[\s\S]*?\*\//g, '')
}

/** 一个文件里所有 import … from '…'、export … from '…'、import '…' 的来源 */
function specifiersOf(code: string): string[] {
  const out: string[] = []
  const src = stripComments(code)
  for (const m of src.matchAll(/(?:^|[\s;])(?:import|export)\s[^'";]*?\sfrom\s*['"]([^'"]+)['"]/g)) out.push(m[1])
  for (const m of src.matchAll(/\bimport\s*\(?\s*['"]([^'"]+)['"]/g)) out.push(m[1])
  // 模块增强：declare module '../engine/types.js' 也是一条引入（类型声明里原样保留）
  for (const m of src.matchAll(/(?:^|[\s;])declare\s+module\s+['"](\.[^'"]*)['"]/g)) out.push(m[1])
  return out
}

function join(from: string, spec: string) {
  const parts = from.split('/').slice(0, -1)
  for (const seg of spec.split('/')) {
    if (seg === '.' || seg === '') continue
    if (seg === '..') {
      if (parts.length && parts[parts.length - 1] !== '..') parts.pop()
      else parts.push('..')
    } else parts.push(seg)
  }
  return parts.join('/')
}

/** 相对引入落到哪个文件上：补 .ts / .tsx，或者是目录下的 index.ts */
function resolveFile(from: string, spec: string): string {
  const base = join(from, spec)
  // 库的源码写的是 .js（发布的 .d.ts 原样保留，NodeNext 下才解析得了）；效果页和测试可以不写扩展名
  const stem = base.replace(/\.js$/, '')
  for (const c of [base, `${stem}.ts`, `${stem}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) if (c in SOURCES) return c
  throw new Error(`${from} 引入的 ${spec} 找不到`)
}

/** 从入口出发的闭包：走到的源文件，和碰到的外部包 */
function closure(entry: string) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const walk = (file: string) => {
    if (files.has(file)) return
    files.add(file)
    for (const spec of specifiersOf(SOURCES[file])) {
      if (spec.startsWith('.')) {
        const relative = resolveFile(file, spec)
        if (relative.split('/')[2] !== file.split('/')[2]) throw new Error('Cross-package file import in ' + file)
        walk(relative)
      } else if (spec.startsWith('@dtjoy-graph/')) {
        const next = aliases.get(spec)
        if (!next || !SOURCES[next]) throw new Error('Invalid workspace import ' + spec)
        walk(next)
      } else packages.add(spec)
    }
  }
  walk(aliases.get(entry) ?? (entry.startsWith('react/') ? REACT + entry.slice(6) : entry.startsWith('vue/') ? VUE + entry.slice(4) : ROOT + entry))
  return { files: [...files], packages: [...packages] }
}

const isReact = (p: string) => p === 'react' || p === 'react-dom' || p.startsWith('react/') || p.startsWith('react-dom/')
const isVue = (p: string) => p === 'vue' || p.startsWith('vue/') || p.startsWith('@vue/')

describe('引入闭包', () => {
  it('分包和兼容包的每个公开入口都有对应源码，不依赖 demo 或 dist', () => {
    const entries: string[] = []
    for (const { name, exports } of Object.values(manifests)) {
      for (const key of Object.keys(exports)) {
        if (key === './package.json') continue
        const entry = name + key.slice(1)
        entries.push(entry)
        const file = aliases.get(entry)!
        expect(file, entry).toMatch(/^\.\.\/packages\/[^/]+\/src\//)
        expect(Object.hasOwn(entry.endsWith('.css') ? styles : SOURCES, file), entry).toBe(true)
        if (name.startsWith('@') && !entry.endsWith('.css')) {
          expect(file, entry).toContain('/packages/' + name.split('/')[1] + '/src/')
        }
        if (name === 'dtjoy-graph') {
          const scoped = key === './containers' ? '@dtjoy-graph/editor/containers'
            : key === './plugins' || key === './expansion' ? '@dtjoy-graph/interaction' + key.slice(1) : /^\.\/(react|vue|workspace-image)(\/|$)/.test(key)
            ? '@dtjoy-graph' + key.slice(1) : '@dtjoy-graph/core' + key.slice(1)
          expect(aliases.get(scoped), entry).toBe(file)
        }
      }
    }
    expect([...aliases.keys()].sort()).toEqual(entries.sort())
  })

  it('workspace source imports stay within the package or use its declared dependency', () => {
    for (const [file, source] of Object.entries(SOURCES)) {
      const name = file.split('/')[2]
      for (const spec of specifiersOf(source)) {
        if (spec.startsWith('.')) {
          expect(resolveFile(file, spec).split('/')[2], file).toBe(name)
        } else if (spec.startsWith('@dtjoy-graph/')) {
          const owner = '@dtjoy-graph/' + name
          const dependency = spec.split('/').slice(0,2).join('/')
          const manifest = Object.values(manifests).find(pkg => pkg.name === owner)
          expect(dependency, file).not.toBe(owner)
          expect(manifest?.dependencies?.[dependency], file + ': ' + spec).toBe('workspace:*')
          expect(aliases.get(spec), file).toBeDefined()
        } else {
          expect(spec, file).not.toMatch(/^dtjoy-graph(?:\/|$)/)
          if (name === 'workspace-image') throw new Error('Unexpected dependency in image exporter: ' + spec)
        }
      }
    }
  })

  it('model, algorithms and 2D layout work without a renderer or a force solver', () => {
    for (const [entry, owners] of [
      ['model', ['model']],
      ['algorithm', ['model','algorithm']],
      ['layout/workspace', ['model','layout']],
      ['layout', ['model','layout']],
    ] as const) {
      const { files, packages } = closure('@dtjoy-graph/' + entry)
      expect(packages,entry).toEqual(entry === 'layout' ? ['d3-force'] : [])
      expect([...new Set(files.map(file => file.split('/')[2]))].sort(),entry).toEqual([...owners].sort())
    }
  })

  it('keeps the interaction and editor entries independent of rendering, layout and the host framework', () => {
    for (const entry of ['interaction','editor','editor/connections','editor/containers','interaction/gestures','interaction/plugins','interaction/expansion']) {
      const { files, packages } = closure('@dtjoy-graph/' + entry)
      expect(packages, entry).toEqual([])
      const owners = new Set(files.map(file => file.split('/')[2]))
      for (const owner of ['layout', 'core', 'vue', 'react']) expect(owners.has(owner),entry).toBe(false)
      if (entry.startsWith('interaction')) expect(owners.has('editor')).toBe(false)
      if (entry === 'interaction/gestures') expect(files).toHaveLength(1)
      if (entry === 'interaction') expect(files.some(file => file.includes('/plugins/'))).toBe(false)
      if (entry !== 'interaction/expansion') expect(files.some(file => file.includes('/expansion/'))).toBe(false)
      if (entry !== 'editor/containers') expect(files.some(file => file.includes('/containers/'))).toBe(false)
      if (entry === 'editor/connections') expect(files.some(file => file.endsWith('/editor.ts'))).toBe(false)
    }
  })

  it('keeps versioned sessions opt-in and free of framework and renderer dependencies', () => {
    const { files, packages } = closure('@dtjoy-graph/core/session')
    // Source traversal also follows the workspace position types into the
    // layout package. check:pack rejects any external runtime import.
    expect(packages.filter(name => name !== 'd3-force')).toEqual([])
    expect(files).toContain(ROOT + 'session/index.ts')
    expect(files.some(file => /\/(?:vue|react|bindings|engine)\//.test(file))).toBe(false)
    for (const entry of ['core', 'core/headless', 'react/graph', 'vue/graph', 'interaction/plugins', 'core/indexeddb']) {
      expect(closure('@dtjoy-graph/' + entry).files.filter(file => file.includes('/session/')), entry).toEqual([])
    }
  })

  it('isolates IndexedDB from sessions and all ordinary workspace imports', () => {
    const { files } = closure('@dtjoy-graph/core/indexeddb')
    expect(files).toContain(ROOT + 'indexeddb/database.ts')
    expect(files.filter(file => /\/(?:vue|react|bindings|engine|workspace-editor)\//.test(file))).toEqual([])
    for (const entry of ['core', 'core/headless', 'react/graph', 'vue/graph', 'core/session']) {
      expect(closure('@dtjoy-graph/' + entry).files.filter(file => file.includes('/indexeddb/')), entry).toEqual([])
    }
  })

  it('Vue and React standalone overviews share gestures without the workspace or editor', () => {
    for (const name of ['vue','react']) {
      const { files, packages } = closure('@dtjoy-graph/' + name + '/overview')
      expect(files).toContain('../packages/interaction/src/gestures.ts')
      expect(files.filter(f => f.startsWith('../packages/editor/') || f.includes('graph-instance/'))).toEqual([])
      expect(files).not.toContain(name === 'vue' ? VUE + 'workspace.ts' : REACT + 'workspace.tsx')
      expect(packages.filter(p => !(name === 'vue' ? isVue(p) : isReact(p)))).toEqual([])
    }
  })

  it('抓得到各种写法', () => {
    const code = `
      import { a } from './a'
      import type { B } from "../b"
      import {
        c,
        type D,
      } from '@x/c'
      export { e } from './e'
      export type * from './f'
      import './side'
      const lazy = () => import('./lazy')
      type T = import("vue").VNode
      // import { no } from './comment'
      /* export { no } from './block' */
    `
    expect(specifiersOf(code)).toEqual(['./a', '../b', '@x/c', './e', './f', './side', './lazy', 'vue'])
  })

  it('核心入口：没有 kgdiff，也没有路径回放和看变化的代码', () => {
    const { files, packages } = closure('index.ts')
    expect(files).toContain(`${ROOT}engine/index.ts`)
    expect(packages.filter((p) => p.startsWith('@kgdiff/'))).toEqual([])
    expect(files.filter((f) => f.startsWith(`${ROOT}path/`) || f.startsWith(`${ROOT}diff/`))).toEqual([])
  })

  it('不带渲染的入口：没有 three，也没有 kgdiff', () => {
    const { files, packages } = closure('headless.ts')
    expect(files).toContain('../packages/layout/src/strata/index.ts')
    expect(files).toContain('../packages/algorithm/src/analysis.ts')
    expect(packages.filter((p) => p === 'three' || p.startsWith('three/') || p.startsWith('@kgdiff/'))).toEqual([])
    expect(files.some((f) => f.startsWith(`${ROOT}renderer/`))).toBe(false)
  })

  it('路径回放的入口：不带 kgdiff', () => {
    const { files, packages } = closure('path/index.ts')
    expect(packages.filter((p) => p.startsWith('@kgdiff/'))).toEqual([])
    expect(files.filter((f) => f.startsWith(`${ROOT}diff/`))).toEqual([])
  })

  it('底层入口（internals）：没有 kgdiff，没有 react，不带渲染器的实现，也没有路径回放和看变化的代码', () => {
    const { files, packages } = closure('internals.ts')
    expect(files).toContain(`${ROOT}model.ts`)
    expect(files).toContain(`${ROOT}styler.ts`)
    expect(packages.filter((p) => p.startsWith('@kgdiff/'))).toEqual([])
    expect(packages.filter(isReact)).toEqual([])
    expect(files.filter((f) => f.startsWith(`${ROOT}path/`) || f.startsWith(`${ROOT}diff/`) || f.startsWith(REACT))).toEqual([])
    // 渲染器只按类型引（export type）：实例由 ctx.renderer 给，入口不带渲染器的实现
    const runtime = specifiersOf(SOURCES[`${ROOT}internals.ts`].replace(/^export type .*$/gm, ''))
    expect(runtime.filter((s) => s.includes('renderer'))).toEqual([])
  })

  it('核心入口不转出底层入口的东西，也不引 internals', () => {
    const src = stripComments(SOURCES[`${ROOT}index.ts`])
    expect(specifiersOf(src).filter((s) => s.includes('internals') || s.includes('model') || s.includes('renderer') || s.includes('pipeline'))).toEqual([])
    for (const name of ['buildModel', 'nodeColor', 'magnitudeOf', 'Styler', 'StyleState', 'StrataRenderer', 'RendererBase', 'RendererOptions', 'composeFrame', 'fadePresence', 'Model']) {
      expect(new RegExp(`\\b${name}\\b`).test(src), name).toBe(false)
    }
    // headless 也不碰它们
    expect(closure('headless.ts').files.filter((f) => f === `${ROOT}model.ts` || f === `${ROOT}styler.ts` || f === `${ROOT}internals.ts`)).toEqual([])
  })

  it('核心的 Strata 不公开渲染器', () => {
    expect(/private readonly renderer: StrataRenderer/.test(SOURCES[`${ROOT}engine/index.ts`])).toBe(true)
  })

  it('看变化的入口带着 kgdiff', () => {
    expect(closure('diff/index.ts').packages.some((p) => p.startsWith('@kgdiff/'))).toBe(true)
  })

  it('dtjoy-graph 里只有 diff/ 目录引入 @kgdiff/*', () => {
    const offenders = Object.keys(SOURCES)
      .filter((f) => !f.startsWith(`${ROOT}diff/`))
      .filter((f) => specifiersOf(SOURCES[f]).some((s) => s.startsWith('@kgdiff/')))
    expect(offenders).toEqual([])
  })

  it('核心的六个入口不带 react，也不碰 react/ 目录', () => {
    for (const entry of ['index.ts', 'headless.ts', 'internals.ts', 'path/index.ts', 'diff/index.ts', 'audit/index.ts']) {
      const { files, packages } = closure(entry)
      expect(packages.filter(isReact), entry).toEqual([])
      expect(files.filter((f) => f.startsWith(REACT)), entry).toEqual([])
    }
  })

  it('React 入口：只依赖 react 和核心，没有 kgdiff，也没有路径回放和看变化的代码', () => {
    const { files, packages } = closure('react/index.ts')
    expect(files).toContain(`${ROOT}engine/index.ts`)
    expect(packages.filter((p) => p.startsWith('@kgdiff/'))).toEqual([])
    expect(files.filter((f) => f.startsWith(`${ROOT}path/`) || f.startsWith(`${ROOT}diff/`))).toEqual([])
    expect(files.filter((f) => f === `${REACT}path.tsx` || f === `${REACT}diff.tsx`)).toEqual([])
  })

  it('React 的路径面板：不带 kgdiff', () => {
    const { files, packages } = closure('react/path.tsx')
    expect(files).toContain(`${ROOT}path/index.ts`)
    expect(packages.filter((p) => p.startsWith('@kgdiff/'))).toEqual([])
    expect(files.filter((f) => f.startsWith(`${ROOT}diff/`) || f === `${REACT}diff.tsx`)).toEqual([])
  })

  it('Vue 是独立入口，核心和 React 的运行时及类型都不依赖 Vue', () => {
    const vue = closure('vue/index.ts')
    expect(vue.packages).toContain('vue')
    expect(vue.packages.filter(p => isReact(p) || p.startsWith('@kgdiff/'))).toEqual([])
    for (const entry of ['index.ts', 'headless.ts', 'internals.ts', 'path/index.ts', 'diff/index.ts', 'audit/index.ts',
      'react/index.ts', 'react/path.tsx', 'react/diff.tsx', 'react/audit.tsx', 'react/workspace.tsx']) {
      const { files, packages } = closure(entry)
      expect(packages.filter(isVue), entry).toEqual([])
      expect(files.filter(f => f.startsWith(VUE)), entry).toEqual([])
    }
  })

  it('Vue 2D shares the camera without importing React or Three', () => {
    const { packages, files } = closure('vue/workspace.ts')
    expect(packages).toContain('vue')
    expect(files).toContain(`${ROOT}bindings/overview-camera.ts`)
    expect(packages.filter(p => isReact(p) || p === 'three' || p.startsWith('three/') || p.startsWith('@kgdiff/'))).toEqual([])
  })

  it('React SVG 工作区不带 three、引擎或差异分析依赖', () => {
    const { packages, files } = closure('react/workspace.tsx')
    expect(packages.some(isReact)).toBe(true)
    expect(packages.filter(p => p === 'three' || p.startsWith('three/') || p.startsWith('@kgdiff/'))).toEqual([])
    expect(files.filter(f => f.startsWith(`${ROOT}engine/`) || f.startsWith(`${ROOT}renderer/`))).toEqual([])
    expect(closure('react/index.ts').files).not.toContain(`${REACT}workspace.tsx`)
  })

  it('审计插件和它的面板：不带 kgdiff，也没有路径回放和看变化的代码', () => {
    for (const entry of ['audit/index.ts', 'react/audit.tsx']) {
      const { files, packages } = closure(entry)
      expect(packages.filter((p) => p.startsWith('@kgdiff/')), entry).toEqual([])
      expect(files.filter((f) => f.startsWith(`${ROOT}path/`) || f.startsWith(`${ROOT}diff/`)), entry).toEqual([])
    }
    expect(closure('react/audit.tsx').files).toContain(`${ROOT}audit/index.ts`)
  })

  it('React 的变化面板经由看变化的入口带着 kgdiff，自己不直接引入', () => {
    const { files, packages } = closure('react/diff.tsx')
    expect(files).toContain(`${ROOT}diff/index.ts`)
    expect(packages.some((p) => p.startsWith('@kgdiff/'))).toBe(true)
    expect(specifiersOf(SOURCES[`${REACT}diff.tsx`]).filter((s) => s.startsWith('@kgdiff/'))).toEqual([])
  })

  it('库里的相对引入都写全扩展名：发布的 .d.ts 原样保留它们，TypeScript 的 NodeNext 模式要求带 .js', () => {
    for (const f of Object.keys(SOURCES)) {
      const bad = specifiersOf(SOURCES[f]).filter((s) => s.startsWith('.') && !s.endsWith('.js') && !s.endsWith('.css'))
      expect(bad, f).toEqual([])
    }
  })

  it('效果页只按包名引入 dtjoy-graph（和用的人一样），不碰库的源码，也不碰 kgdiff', () => {
    const ENTRIES = ['dtjoy-graph', 'dtjoy-graph/headless', 'dtjoy-graph/indexeddb', 'dtjoy-graph/path', 'dtjoy-graph/diff', 'dtjoy-graph/audit',
      'dtjoy-graph/react', 'dtjoy-graph/react/path', 'dtjoy-graph/react/diff', 'dtjoy-graph/react/audit', 'dtjoy-graph/react/styles.css',
      'dtjoy-graph/react/workspace', 'dtjoy-graph/react/workspace.css', 'dtjoy-graph/vue', 'dtjoy-graph/vue/workspace',
      'dtjoy-graph/vue/workspace.css', 'dtjoy-graph/workspace-worker?worker&inline']
    const demo = Object.keys(DEMO)
    expect(demo).toContain('../demo/src/App.tsx')
    for (const f of demo) {
      const specs = specifiersOf(DEMO[f])
      expect(specs.filter((s) => s.startsWith('dtjoy-graph') && !ENTRIES.includes(s)), f).toEqual([])
      expect(specs.filter(s => s.startsWith('@dtjoy-graph/') && !aliases.has(s)), f).toEqual([])
      // 演示入口直接加载独立的工作区示例。两个示例各自独立，不从主仓库借用实现。
      const base = f.startsWith('../demo/') ? '../demo/src/' : f.split('/src/')[0] + '/src/'
      const allowed = (s: string) => join(f, s).startsWith(base) ||
        (f === '../demo/src/main.tsx' && s === '../../examples/workspace/src/Topology') ||
        (f === '../demo/src/live.ts' && s === '../../examples/vue/src/live')
      expect(specs.filter(s => s.startsWith('.') && !allowed(s)), f).toEqual([])
    }
    // 变化的颜色、文字都交给 DiffPanel
    expect(specifiersOf(DEMO['../demo/src/App.tsx']).filter((s) => s.startsWith('@kgdiff/'))).toEqual([])
  })

})
