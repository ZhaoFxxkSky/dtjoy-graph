import { mkdir, readFile, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runTool } from './run-tool.mjs'

export const packageNames = ['model','algorithm','layout','interaction','editor','core','react','vue','workspace-image']

export async function packageArchives(includeCompat = false) {
  const folders = packageNames.map(name => 'packages/' + name)
  if (includeCompat) folders.unshift('.')
  return Promise.all(folders.map(async folder => {
    const { name, version } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'))
    const archive = name.replace(/^@/, '').replace('/', '-') + '-' + version + '.tgz'
    return { folder, archive }
  }))
}

export async function packPackages(downloads, includeCompat = false) {
  await mkdir(downloads,{recursive:true})
  const tarballs=[]
  for (const { folder, archive } of await packageArchives(includeCompat)) {
    runTool('pnpm',['pack','--pack-destination',downloads],{cwd:resolve(folder),stdio:'pipe'})
    const info=await stat(join(downloads,archive))
    if (!info.isFile() || !info.size) throw new Error('Empty package '+archive)
    tarballs.push(archive)
  }
  return tarballs
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const name of await packPackages(resolve('artifacts'))) console.log('Packed', name)
}
