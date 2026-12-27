// Single-process loopback example. Run pnpm build and pnpm server from this example.
// The role is server configuration. No account service or production deployment is included.
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { createGraphWorkspace, readGraphWorkspace } from 'dtjoy-graph/headless'
import { shared } from './src/sample.ts'

const here = dirname(fileURLToPath(import.meta.url))
const types = { js:'text/javascript', css:'text/css', html:'text/html', svg:'image/svg+xml' }
const maxBytes = 4 * 1024 * 1024

function validated(raw) {
  const { data,view } = readGraphWorkspace(raw)
  if (!data.nodes.length || data.nodes.length>60 || data.relations.length>200)
    throw new TypeError('Example graph exceeds local canvas limits')
  return createGraphWorkspace(data,view)
}

export function createDemoServer({ file=join(here,'.dtjoy/payment.json'), readOnly=false }={}) {
  let current = {version:'"v1"',workspace:shared}
  if (existsSync(file)) {
    const loaded = JSON.parse(readFileSync(file,'utf8'))
    if (!/^"v[1-9]\d*"$/.test(loaded.version)) throw new TypeError('Invalid stored version')
    current = {version:loaded.version,workspace:validated(loaded.workspace)}
  }
  function persist(workspace) {
    const version = '"v'+(BigInt(current.version.slice(2,-1))+1n)+'"'
    const next = { version, workspace }
    mkdirSync(dirname(file),{recursive:true})
    const temp = file+'.'+randomUUID()+'.tmp'
    writeFileSync(temp,JSON.stringify(next),{flag:'wx'})
    renameSync(temp,file)
    current=next
  }
  const server = createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    function finish(status,body) {
      res.statusCode=status
      res.end(body)
    }
    const host='127.0.0.1:'+server.address().port
    if (req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host)) return finish(403)
    const path=req.url.split('?')[0]
    if (path==='/api/payment') {
      if (req.method==='GET') {
        res.setHeader('Content-Type','application/json')
        res.setHeader('ETag',current.version)
        return finish(200,JSON.stringify(current.workspace))
      }
      if (req.method!=='PUT') return finish(405)
      if (readOnly) return finish(403)
      const expected=req.headers['if-match']
      if (!expected) return finish(428)
      if (expected!==current.version) return finish(412)
      if (req.headers['content-type']?.split(';')[0].trim()!=='application/json') return finish(415)
      const chunks=[]
      let size=0, workspace
      try {
        for await (const part of req) {
          size+=part.length
          if (size>maxBytes) return finish(413)
          chunks.push(part)
        }
        workspace=validated(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {return finish(400)}
      // Recheck after reading the body. No await between the check and the file replacement.
      if (expected!==current.version) return finish(412)
      try { persist(workspace) } catch {return finish(500)}
      res.setHeader('ETag',current.version)
      return finish(204)
    }
    if (req.method!=='GET') return finish(405)
    if (path==='/' && !req.url.includes('?')) {
      res.setHeader('Location','/?panel=sync&store=http')
      return finish(302)
    }
    if (path!=='/' && !/^\/assets\/[a-zA-Z0-9._-]+\.(js|css|svg)$/.test(path)) return finish(404)
    const asset=path==='/'?'index.html':path.slice(1)
    try {
      const bytes=readFileSync(join(here,'dist',asset))
      res.setHeader('Content-Type',types[asset.split('.').at(-1)]+'; charset=utf-8')
      finish(200,bytes)
    } catch {finish(404)}
  })
  return server
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const port=Number(process.env.DTJOY_SYNC_PORT ?? 5274)
  const readOnly=process.argv.includes('--readonly')
  const server=createDemoServer({file:process.env.DTJOY_SYNC_FILE,readOnly})
  server.listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/',readOnly?'read only':'editable'))
}
