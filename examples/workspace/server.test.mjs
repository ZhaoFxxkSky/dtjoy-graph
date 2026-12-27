import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createHttpWorkspaceStorage, createWorkspaceSync, mergeGraphWorkspaces } from 'dtjoy-graph/headless'
import { createDemoServer } from './server.mjs'

async function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'dtjoy-http-'))
  const file=join(dir,'snapshot.json')
  let server
  async function stop() {
    if (server?.listening) await new Promise(resolve=>server.close(resolve))
  }
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})})
  async function launch(readOnly=false) {
    await stop()
    server=createDemoServer({file,readOnly})
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    return 'http://127.0.0.1:'+server.address().port+'/api/payment'
  }
  return {launch,url:await launch(),file}
}

test('two writers using the same version cannot both commit, and a restart retains the winner',async t=>{
  const {launch,url}=await setup(t)
  const storage=createHttpWorkspaceStorage(url)
  const initial=await storage.load()
  const attempts=await Promise.all(['A','B'].map(async label=>{
    const copy=structuredClone(initial.workspace)
    copy.data.nodes[0].label=label
    return {result:await storage.save(copy,initial.version),label}
  }))
  assert.deepEqual(attempts.map(a=>a.result.status).sort(),['conflict','saved'])
  const saved=attempts.find(a=>a.result.status==='saved')
  const loser=attempts.find(a=>a.result.status==='conflict')
  assert.equal(loser.result.current.workspace.data.nodes[0].label,saved.label)
  const restored=await createHttpWorkspaceStorage(await launch()).load()
  assert.deepEqual(restored,loser.result.current)
  assert.equal(restored.version,'"v2"')
})

test('read-only server rejects even a direct PUT with a current version',async t=>{
  const {launch}=await setup(t)
  const storage=createHttpWorkspaceStorage(await launch(true))
  const initial=await storage.load()
  const sync=createWorkspaceSync(initial,storage)
  const local=structuredClone(initial.workspace)
  local.data.title='Local draft'
  sync.edit(local)
  await sync.save()
  assert.equal(sync.snapshot().status,'denied')
  assert.equal(sync.snapshot().dirty,true)
  assert.deepEqual(await storage.load(),initial)
})

test('rejects missing and stale versions and invalid documents before replacing the file',async t=>{
  const {url}=await setup(t)
  const storage=createHttpWorkspaceStorage(url)
  const initial=await storage.load()
  const put=async (tag,body)=>fetch(url,{method:'PUT',headers:{'Content-Type':'application/json',...(tag?{'If-Match':tag}:{})},body})
  assert.equal((await put(undefined,'{}')).status,428)
  assert.equal((await put('*','{}')).status,412)
  assert.equal((await put(initial.version,'{}')).status,400)
  assert.equal((await put(initial.version,'{')).status,400)
  assert.deepEqual(await storage.load(),initial)
})

test('merge keeps independent changes and a second write uses the updated version',async t=>{
  const {url}=await setup(t)
  const storage=createHttpWorkspaceStorage(url)
  const initial=await storage.load()
  const session=createWorkspaceSync(initial,storage)
  const remote=structuredClone(initial.workspace)
  remote.data.nodes[0].attrs.owner='Remote owner'
  await storage.save(remote,initial.version)
  initial.workspace.data.nodes[0].label='Local label'
  session.edit(initial.workspace)
  await session.save()
  const conflict=session.snapshot()
  const result=mergeGraphWorkspaces(conflict.base.workspace,conflict.local,conflict.remote.workspace)
  assert.equal(result.conflicts.length,0)
  session.resolve(result.workspace)
  await session.save()
  const current=await storage.load()
  assert.equal(current.version,'"v3"')
  assert.equal(current.workspace.data.nodes[0].attrs.owner,'Remote owner')
  assert.equal(current.workspace.data.nodes[0].label,'Local label')
  assert.equal(session.snapshot().dirty,false)
})
