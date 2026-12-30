import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'vite'
import { block, compileVue, writeGuideSamples } from './samples.mjs'

const guides = ['README.md', 'README.zh-CN.md']

// Exercise the exact guide against the packaged adapters and the consumer's
// own framework. The only backend is a local fetch stub returning README data.
function sessionGuide(view, entry) {
  entry.push(
    "import { createGraphWorkspace } from 'dtjoy-graph/headless'",
    "import { openDocument, canLeave } from './session.ts'",
    "import DocumentView from './" + view + "'",
    "const file = createGraphWorkspace(data0)",
    "globalThis.fetch = async (_, init) => {",
    "  assert.equal(init.method, 'GET')",
    `  return Response.json(file, { headers: { ETag: '"one"' } })`,
    "}",
    "const session = await openDocument('/guide-example')",
    "try {",
    "  const html = await render(DocumentView, { session })",
    "  assert.ok(html.includes('dg-commands'))",
    `  assert.ok(html.includes('ready') && html.includes('data-node-id="' + data0.nodes[0].id + '"'))`,
    "  assert.equal(await canLeave(session), true)",
    "} finally { session.dispose() }",
  )
}

// Render a real archive preview from the guide. A detached reader also lets
// the same restore flow run in SSR without opening a browser database.
function versionGuide(view, entry) {
  entry.push(
    "import { previewVersion } from './versions.ts'",
    "import VersionView from './" + view + "'",
    "const live = await openDocument('/guide-example')",
    "try {",
    "  const old = createGraphWorkspace({ ...data0, title: 'Archived' })",
    "  const preview = await previewVersion(live, {",
    "    loadArchivedVersion: async version => ({ version, workspace: old }),",
    "  }, 'v1')",
    "  const html = await render(VersionView, { preview, onRestored() {}, onFailed: assert.fail })",
    "  assert.ok(html.includes('还原') && html.includes('data-node-id='))",
    "  preview.restore()",
    "  assert.equal(live.getSnapshot().dirty, true)",
    "  assert.equal(live.editor.snapshot().data.title, 'Archived')",
    "  live.editor.undo()",
    "  assert.equal(live.getSnapshot().dirty, false)",
    "} finally { live.dispose() }",
  )
}

export async function verifyReadmes(cwd, framework) {
  const vue = framework === 'vue'
  const entry = vue ? [
    "import { createSSRApp } from 'vue'",
    "import { renderToString } from 'vue/server-renderer'",
    'const render = (App, props) => renderToString(createSSRApp(App, props))',
  ] : [
    "import { createElement } from 'react'",
    "import { renderToStaticMarkup } from 'react-dom/server'",
    'const render = (App, props) => renderToStaticMarkup(createElement(App, props))',
  ]
  entry.push("import assert from 'node:assert/strict'")
  const files = []
  for (const [i, filename] of guides.entries()) {
    const markdown = readFileSync(new URL('../../' + filename, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
    const folder = 'sample-' + i
    mkdirSync(join(cwd, folder))
    writeFileSync(join(cwd, folder, 'data.ts'), block(markdown, 'ts', filename))
    const component = block(markdown, vue ? 'vue' : 'tsx', filename)
    const file = folder + (vue ? '/App.ts' : '/App.tsx')
    writeFileSync(join(cwd, file), vue ? compileVue(cwd, component, filename + '.vue') : component)
    files.push(file)
    entry.push(
      `import App${i} from './${file}'`,
      `import { data as data${i} } from './${folder}/data.ts'`,
      `const html${i} = await render(App${i})`,
      `assert.ok(data${i}.nodes.length && data${i}.relations.length, '${filename} has no graph')`,
      `for (const node of data${i}.nodes) assert.ok(html${i}.includes('data-node-id="' + node.id + '"'), '${filename} missing node ' + node.id)`,
      `for (const edge of data${i}.relations) assert.ok(html${i}.includes('data-edge-id="' + edge.id + '"'), '${filename} missing edge ' + edge.id)`,
    )
  }
  const samples = writeGuideSamples(cwd, vue)
  sessionGuide(samples.document, entry)
  versionGuide(samples.version, entry)
  const input = join(cwd, 'readme.mjs')
  writeFileSync(input, entry.join('\n'))
  await build({
    root: cwd, configFile: false, envFile: false, logLevel: 'error',
    ssr: { noExternal: ['dtjoy-graph'] },
    build: {
      ssr: input, target: 'esnext',
      rolldownOptions: { output: { entryFileNames: 'readme.mjs' } },
    },
  })
  execFileSync(process.execPath, ['dist/readme.mjs'], { cwd, stdio: 'inherit' })
  return { files: [...files, ...samples.files], readmeExamples: files.length, sessionExamples: 1, versionExamples: 1 }
}
