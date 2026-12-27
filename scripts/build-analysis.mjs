// Build one portable, offline explorer. The import worker is inline and the renderer only sees small subgraphs.
import { build } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const read = file => readFile(file, 'utf8')
const { version } = JSON.parse(await read('package.json'))
const result = await build({
  configFile: 'demo/vite.config.ts',
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false, target: 'es2022', minify: 'oxc',
    rolldownOptions: { input: resolve('demo/src/standalone.tsx') },
    lib: { entry: resolve('demo/src/standalone.tsx'), formats: ['es'] },
  },
})
const { output } = Array.isArray(result) ? result[0] : result
const entry = output.find(item => item.type === 'chunk' && item.isEntry)
if (!entry || entry.imports.length || entry.dynamicImports.length) throw new Error('The explorer needs external modules')
const css = output.filter(item => item.type === 'asset' && item.fileName.endsWith('.css')).map(item => item.source).join('\n')
if (!css) throw new Error('Missing explorer CSS')
const notices = await Promise.all(['LICENSE', 'THIRD_PARTY_NOTICES.md', 'node_modules/three/LICENSE',
  'node_modules/react/LICENSE', 'node_modules/react-dom/LICENSE'].map(read))
const html = (await read('demo/index.html'))
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace('<script type="module" src="/src/main.tsx"></script>', () =>
    '<!--\n' + notices.join('\n').replaceAll('-->', '-- >') + '\n-->\n<script type="module">' +
    entry.code.replace(/<\/script/gi, '<\\/script') + '</script>')
const target = 'artifacts/dtjoy-analysis-' + version.split('.').slice(0, 2).join('.') + '.html'
await mkdir('artifacts', { recursive: true })
await writeFile(target, html)
const editor = target.replace('dtjoy-analysis-', 'dtjoy-editor-')
await writeFile(editor, html.replace('<body>', '<body data-start="edit">'))
console.log('Offline analysis and editor pages built in', target, editor)
