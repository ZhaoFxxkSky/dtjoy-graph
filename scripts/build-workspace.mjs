// Inline the consumer built against dist/, with no development aliases or network dependencies.
import { build } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const read = path => readFile(path, 'utf8')
const { version } = JSON.parse(await read('package.json'))
async function portable(project, template, main, slug, licensesOf) {
  const built = await build({
    root: resolve('examples/'+project),
    configFile: project==='vue' ? false : resolve('examples/workspace/vite.config.ts'),
    define: { __VUE_OPTIONS_API__: true, __VUE_PROD_DEVTOOLS__: false, __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false, 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false, target: 'es2022', minify: 'oxc',
      lib: { entry: resolve('examples/'+project+'/src/'+main), formats: ['es'] },
    },
  })
  const { output } = Array.isArray(built) ? built[0] : built
  const entry = output.find(asset => asset.type === 'chunk' && asset.isEntry)
  const css = output.filter(asset => asset.type === 'asset' && asset.fileName.endsWith('.css')).map(asset => asset.source).join('\n')
  if (!entry || entry.imports.length || entry.dynamicImports.length || !css) throw new Error('Expected self-contained workspace')
  const licenses = await Promise.all(['LICENSE', 'THIRD_PARTY_NOTICES.md', ...licensesOf.map(name=>'node_modules/'+name+'/LICENSE')].map(read))
  const html = (await read('examples/'+project+'/'+template))
    .replace('</head>', () => '<style>' + css + '</style></head>')
    .replace('<script type="module" src="/src/'+main+'"></script>', () =>
      '<!--\n' + licenses.join('\n').replaceAll('-->', '-- >') + '\n-->\n<script type="module">' +
      entry.code.replace(/<\/script/gi, '<\\/script') + '</script>')
  const target = 'artifacts/dtjoy-'+slug+'-' + version.split('.').slice(0, 2).join('.') + '.html'
  await mkdir('artifacts', { recursive: true })
  await writeFile(target, html)
  console.log('Offline workspace built in', target)
}
await portable('workspace','index.html','main.tsx','components',['react','react-dom'])
await portable('vue','live.html','live.ts','live',['vue'])
