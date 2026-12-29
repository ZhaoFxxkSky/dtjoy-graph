// Publish only the examples and the source files referenced by the documentation.
import { copyFile, mkdir, readdir, unlink } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

const target=resolve('docs/public')
const pub=async (file,dest)=>{
  const output=join(target,dest)
  await mkdir(dirname(output),{recursive:true})
  await copyFile(file,output)
}
// VitePress copies public/ in full. Retire archives left by earlier documentation builds.
const generated = /^dtjoy-graph(?:-(?:core|react|vue|workspace-image))?-\d+\.\d+\.\d+(?:-[\w.-]+)?\.tgz$/
for (const entry of await readdir(target, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name !== 'downloads') continue
  const folder = join(target, entry.name)
  for (const file of await readdir(folder, { withFileTypes: true })) {
    if (file.isFile() && generated.test(file.name)) await unlink(join(folder, file.name))
  }
}

const assets=await readdir('demo/dist/assets')
if (!assets.length) throw new Error('Build the demo before preparing documentation')
for (const file of assets) {
  if (!/^[\w.-]+\.(js|css|wasm|svg|png)$/.test(file)) throw new Error('Unexpected demo asset '+file)
  await pub('demo/dist/assets/'+file,'previews/assets/'+file)
}
for (const file of ['index.html','live.html']) await pub('demo/dist/'+file,'previews/'+file)
// Retire only obsolete files from the generated asset folder.
for(const file of await readdir(join(target,'previews/assets'))){
  if(!assets.includes(file) && /^[\w.-]+-[\w-]{8}\.(js|css|wasm)$/.test(file))
    await unlink(join(target,'previews/assets',file))
}
for (const file of [
  'demo/src/import-graph.ts','demo/src/EditSpace.tsx','demo/src/Explorer.tsx',
  'examples/vue/src/live.ts','examples/vue/src/main.ts','examples/workspace/src/useLayout.ts',
  'examples/workspace/src/sync-store.ts','examples/workspace/src/SyncDemo.tsx',
  'examples/workspace/server.mjs','examples/plugin/src/highlight-type.ts',
  'examples/plugin/src/neighbourhood.ts','CONTRIBUTING.md','CHANGELOG.md','LICENSE','THIRD_PARTY_NOTICES.md',
]) await pub(file,'source/'+basename(file)+'.txt')
console.log('Documentation assets ready',assets.length,'demo assets')
