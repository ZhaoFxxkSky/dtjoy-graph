// Build the documentation against the package users can download. Never copy arbitrary workspace files.
import { copyFile, mkdir, readdir, unlink } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { packPackages } from './pack-packages.mjs'

const target=resolve('docs/public')
const pub=async (file,dest)=>{
  const output=join(target,dest)
  await mkdir(dirname(output),{recursive:true})
  await copyFile(file,output)
}
const downloads=join(target,'downloads')
const tarballs=await packPackages(downloads, true)
// VitePress copies the entire public directory, including past builds.
const generated = /^dtjoy-graph(?:-(?:core|react|vue|workspace-image))?-\d+\.\d+\.\d+(?:-[\w.-]+)?\.tgz$/
for (const entry of await readdir(downloads, { withFileTypes: true })) {
  if (entry.isFile() && generated.test(entry.name) && !tarballs.includes(entry.name)) {
    await unlink(join(downloads, entry.name))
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
console.log('Documentation assets ready',tarballs.join(', '),assets.length,'demo assets')
