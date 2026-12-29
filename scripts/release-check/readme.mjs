import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { build } from 'vite'

const guides = ['README.md', 'README.zh-CN.md']

function block(markdown, language, filename) {
  const blocks = [...markdown.matchAll(/^```(ts|vue|tsx)\n([\s\S]*?)^```$/gm)]
    .filter(match => match[1] === language)
  assert.equal(blocks.length, 1, filename + ' needs one quick start for ' + language)
  return blocks[0][2]
}

// Use the consumer's own Vue compiler. The template must render the same
// sample that users copy, including the data import and component props.
function compileVue(cwd, source, filename) {
  const { parse, compileScript } = createRequire(join(cwd, 'package.json'))('vue/compiler-sfc')
  const { descriptor, errors } = parse(source, { filename })
  assert.deepEqual(errors, [])
  return compileScript(descriptor, { id: 'quick-start', inlineTemplate: true }).content
}

export async function verifyReadmes(cwd, framework) {
  const vue = framework === 'vue'
  const entry = vue ? [
    "import { createSSRApp } from 'vue'",
    "import { renderToString } from 'vue/server-renderer'",
    'const render = App => renderToString(createSSRApp(App))',
  ] : [
    "import { createElement } from 'react'",
    "import { renderToStaticMarkup } from 'react-dom/server'",
    'const render = App => renderToStaticMarkup(createElement(App))',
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
  return files
}
