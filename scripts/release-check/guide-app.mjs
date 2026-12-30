import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'
import { runTool } from '../run-tool.mjs'
import { writeGuideSamples } from './samples.mjs'

const html = `<!doctype html>
<meta charset="utf-8">
<style>main{display:grid;grid-template-columns:1fr 1fr;gap:16px}article{min-width:0}</style>
<main><article id="live"></article><article id="preview"></article></main>
<div id="note"></div><script type="module" src="./app.ts"></script>`

function entry(vue, split) {
  const mount = vue ? `import { createApp } from 'vue'
    const mount = (selector, App, props) => createApp(App, props).mount(selector)`
    : `import { createElement, StrictMode } from 'react'
    import { createRoot } from 'react-dom/client'
    const mount = (selector, App, props) => createRoot(document.querySelector(selector))
      .render(createElement(StrictMode, null, createElement(App, props)))`
  return `${mount}
    import { createGraphWorkspace } from '${split ? '@dtjoy-graph/core' : 'dtjoy-graph'}/headless'
    import { openWithHistory } from './versions'
    import DocumentView from './DocumentView'
    import VersionView from './VersionView'

    const file = createGraphWorkspace({
      version: 2, layers: [{ id: 'app', name: 'Application' }],
      nodes: [{ id: 'a', layer: 'app', label: 'Before' }, { id: 'b', layer: 'app', label: 'Pay' }],
      relations: [{ id: 'pay', source: 'a', target: 'b' }],
    }, {
      theme: 'ocean', lockedIds: ['b'],
      positions: new Map([['a', { x: 30, y: 60 }], ['b', { x: 280, y: 50 }]]),
    })
    const doc = await openWithHistory('account/article', file)
    const { session } = doc
    if (!(await doc.list()).length) {
      session.editor.commit(
        { positions: new Map([['a', { x: 40, y: -50 }], ['b', { x: 290, y: 130 }]]) },
        { type: 'updateNode', id: 'a', changes: { label: 'After' } },
      )
      await session.save()
    }
    const preview = await doc.preview((await doc.list())[0].version)
    const note = document.querySelector('#note')
    mount('#live', DocumentView, { session })
    mount('#preview', VersionView, {
      preview,
      onRestored() { note.textContent = 'restored' },
      onFailed(error) { note.textContent = error.code },
    })
    window.readDocument = async () => ({
      file: session.editor.snapshot(),
      version: session.getSnapshot().version,
      history: (await doc.list()).map(row => row.version),
    })
    window.addEventListener('pagehide', doc.close, { once: true })
  `
}

function install(cwd, options, peers, split) {
  const { archives, offline, version } = options
  const dependencies = { ...peers }
  const config = ['packages: []', 'autoInstallPeers: false']
  const framework = peers.vue ? 'vue' : 'react'
  const direct = split ? ['@dtjoy-graph/core', '@dtjoy-graph/' + framework] : ['dtjoy-graph']
  if (split) config.push('overrides:')
  for (const [name, source] of archives) {
    if (split !== name.startsWith('@')) continue
    if (['@dtjoy-graph/vue', '@dtjoy-graph/react', '@dtjoy-graph/workspace-image'].includes(name) && !direct.includes(name)) continue
    const archive = name.replace(/^@/, '').replace('/', '-') + '.tgz'
    copyFileSync(source, join(cwd, archive))
    if (direct.includes(name)) dependencies[name] = 'file:./' + archive
    if (split) config.push("  '" + name + "': 'file:./" + archive + "'")
  }
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'guide-consumer', private: true, type: 'module', dependencies }))
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), config.join('\n') + '\n')
  const flags = ['install', '--ignore-scripts', '--no-frozen-lockfile']
  if (offline) flags.push('--offline')
  runTool('pnpm', flags, { cwd, stdio: ['ignore', 'pipe', 'inherit'] })
  for (const id of [...direct, framework]) {
    const path = join(cwd, 'node_modules', id)
    assert.ok(realpathSync(path).startsWith(join(cwd, 'node_modules')), 'Unexpected workspace link for ' + id)
    const manifest = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
    assert.equal(manifest.version, id === framework ? peers[id] : version)
  }
  assert.ok(!existsSync(join(cwd, 'node_modules', peers.vue ? 'react' : 'vue')))
  if (split) assert.ok(!existsSync(join(cwd, 'node_modules', 'dtjoy-graph')))
}

// Vite 只从临时项目解析依赖。发布验收在仓库外运行，不使用源码别名。
export async function buildGuideApp(options, peers, split) {
  const vue = Boolean(peers.vue)
  const name = (vue ? 'vue-' + peers.vue : 'react-' + peers.react) + (split ? '-split' : '-compat')
  const cwd = join(options.dir, name)
  mkdirSync(cwd)
  install(cwd, options, peers, split)
  writeGuideSamples(cwd, vue, split)
  writeFileSync(join(cwd, 'index.html'), html)
  writeFileSync(join(cwd, 'app.ts'), entry(vue, split))
  const bundle = await build({
    root: cwd, configFile: false, envFile: false, logLevel: 'error',
    build: { write: false, target: 'esnext' },
  })
  const files = new Map(), three = new Set()
  for (const { output } of [bundle].flat()) {
    for (const item of output) {
      if (item.type === 'chunk' && Object.keys(item.modules).some(path =>
        path.replaceAll('\\', '/').includes('/node_modules/three/'))) three.add(item.fileName)
      files.set(item.fileName, item.type === 'chunk' ? item.code : Buffer.from(item.source))
    }
  }
  assert.ok(files.has('index.html') && three.size, 'Expected an app and a lazy 3D renderer')
  return { name, files, three }
}
