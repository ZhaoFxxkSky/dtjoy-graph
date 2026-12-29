// The compatibility archive links each workspace import to one local declaration.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packageNames } from './pack-packages.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(join(root, path), 'utf8')
const manifests = new Map(packageNames.map(name => [name, JSON.parse(read('packages/' + name + '/package.json'))]))
const version = JSON.parse(read('package.json')).version
const outputs = new Set()
function destination(name, file) {
  if (name === 'core') return file
  if (name === 'workspace-image' && file === 'index.d.ts') return 'workspace-image.d.ts'
  return name + '/' + file
}
for (const [name,pkg] of manifests) {
  const folder = 'packages/' + name
  if (pkg.version !== version) throw new Error(pkg.name + ' and dtjoy-graph must use the same version')
  const dist = folder + '/dist'
  for (const path of readdirSync(join(root, dist), { recursive: true })) {
    if (!path.endsWith('.d.ts')) continue
    const file = path.replaceAll('\\', '/')
    const target = destination(name,file)
    if (outputs.has(target)) throw new Error('Duplicate declaration ' + target)
    outputs.add(target)
    const source = read(dist + '/' + path)
    const fixed = source.replace(/(['"])@dtjoy-graph\/([a-z-]+)(\/[^'"]+)?\1/g, (_, quote, owner, sub = '') => {
      const entry = manifests.get(owner)?.exports['.' + sub]
      if (!entry?.types) throw new Error('Unknown package entry ' + owner + sub)
      const js = destination(owner, entry.types.slice('./dist/'.length)).replace(/\.d\.ts$/, '.js')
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
