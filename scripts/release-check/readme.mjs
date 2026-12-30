import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { build } from 'vite'

const guides = ['README.md', 'README.zh-CN.md']

function block(markdown, language, filename, label) {
  const blocks = [...markdown.matchAll(/^```(ts|vue|tsx)(?: \[([^\]\n]+)\])?\n([\s\S]*?)^```$/gm)]
    .filter(match => match[1] === language && match[2] === label)
  assert.equal(blocks.length, 1, filename + ' needs one snippet for ' + (label ?? language))
  return blocks[0][3]
}

// Use the consumer's own Vue compiler. The template must render the same
// sample that users copy, including the data import and component props.
function compileVue(cwd, source, filename) {
  const { parse, compileScript } = createRequire(join(cwd, 'package.json'))('vue/compiler-sfc')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  return compileScript(descriptor, { id: 'quick-start', inlineTemplate: true }).content
}

// Exercise the exact guide against the packaged adapters and the consumer's
// own framework. The only backend is a local fetch stub returning README data.
function sessionGuide(cwd, vue, entry) {
  const filename = 'docs/guide/workspace-session.md'
  const guide = readFileSync(new URL('../../' + filename, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
  const source = block(guide, vue ? 'vue' : 'tsx', filename, vue ? 'Vue' : 'React')
  const view = vue ? 'DocumentView.ts' : 'DocumentView.tsx'
  writeFileSync(join(cwd, view), vue ? compileVue(cwd, source, 'DocumentView.vue') : source)
  writeFileSync(join(cwd, 'session.ts'), block(guide, 'ts', filename, 'session.ts'))
  writeFileSync(join(cwd, 'local.ts'), block(guide, 'ts', filename, 'local.ts'))
  writeFileSync(join(cwd, 'review.ts'), block(guide, 'ts', filename))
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
  return [view, 'session.ts', 'local.ts', 'review.ts']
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
  const sessionFiles = sessionGuide(cwd, vue, entry)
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
  return { files: [...files, ...sessionFiles], readmeExamples: files.length, sessionExamples: 1 }
}
