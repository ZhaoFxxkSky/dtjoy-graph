// The standalone dtjoy-graph archive ships the same declarations as the four packages.
// Link their imports to a single local copy of the core declarations (including module augmentations).
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(join(root, path), 'utf8')
const core = JSON.parse(read('packages/core/package.json'))
const version = JSON.parse(read('package.json')).version
const outputs = new Set()
for (const name of ['core', 'react', 'vue', 'workspace-image']) {
  const folder = 'packages/' + name
  const pkg = JSON.parse(read(folder + '/package.json'))
  if (pkg.version !== version) throw new Error(pkg.name + ' and dtjoy-graph must use the same version')
  const dist = folder + '/dist'
  for (const path of readdirSync(join(root, dist), { recursive: true })) {
    if (!path.endsWith('.d.ts')) continue
    const file = path.replaceAll('\\', '/')
    const target = name === 'core' ? file
      : name === 'workspace-image' && file === 'index.d.ts' ? 'workspace-image.d.ts' : name + '/' + file
    if (outputs.has(target)) throw new Error('Duplicate declaration ' + target)
    outputs.add(target)
    const source = read(dist + '/' + path)
    const fixed = source.replace(/(['"])@dtjoy-graph\/core(\/[^'"]+)?\1/g, (_, quote, sub = '') => {
      const entry = core.exports['.' + sub]
      if (!entry?.types) throw new Error('Unknown core entry ' + sub)
      const js = entry.types.slice('./dist/'.length).replace(/\.d\.ts$/, '.js')
      const relative = posix.relative(posix.dirname(target), js)
      return quote + (relative.startsWith('.') ? '' : './') + relative + quote
    })
    if (fixed.includes('@dtjoy-graph/')) throw new Error('Unresolved workspace reference in ' + target)
    const output = join(root, 'dist', target)
    mkdirSync(dirname(output), { recursive:true })
    writeFileSync(output, fixed)
  }
}
console.log('Compatibility package linked', outputs.size, 'declarations')
