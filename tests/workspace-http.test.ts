import { describe, expect, it, vi } from 'vitest'
import { createHttpWorkspaceStorage, type HttpWorkspaceStorageOptions } from '../packages/core/src/workspace-http'
import { createWorkspaceSync, type WorkspaceStorage } from '../packages/core/src/workspace-sync'
import { createGraphWorkspace, type GraphWorkspace } from '../packages/core/src/workspace'

const path = '/workspaces/billing'
const initial = createGraphWorkspace({
  version: 2, layers: [{ id: 'services', name: 'Services' }],
  nodes: [{ id: 'pay', layer: 'services', label: '支付' }],
  relations: [],
}, { routing: 'orthogonal', positions: new Map([['pay', { x: 120, y: 20 }]]) })
const local: GraphWorkspace = { ...initial, theme: 'orchid' }
const remote: GraphWorkspace = { ...initial, theme: 'sunset' }
type Fetch = NonNullable<HttpWorkspaceStorageOptions['fetch']>

function workspace(value: unknown = initial, etag = '"v1"') {
  return Response.json(value, { headers: { etag } })
}
function reply(status: number, etag?: string) {
  return new Response(null, { status, headers: etag ? { ETag: etag } : undefined })
}
function mock(...queue: (Response | Error)[]) {
  const calls: Parameters<Fetch>[] = []
  const fetch: Fetch = async (url, init) => {
    calls.push([url, init])
    const value = queue.shift()
    if (!value) throw new Error('Unexpected request')
    if (value instanceof Error) throw value
    return value
  }
  const headers = { Authorization: 'Bearer fixture', 'X-Project': 'billing' }
  const storage: WorkspaceStorage = createHttpWorkspaceStorage(path, { fetch, headers })
  return { calls, headers, storage }
}

describe('createHttpWorkspaceStorage', () => {
  it('uses the raw workspace and exact quoted tag, protecting request headers and caller snapshots', async () => {
    const tag = '"a,b:2!"'
    const { storage, calls, headers } = mock(workspace(initial, tag), reply(204, '"v2"'))
    headers.Authorization = 'Changed after construction'
    expect(calls).toHaveLength(0)
    const loaded = await storage.load()
    expect(loaded).toEqual({ workspace: initial, version: tag })
    expect(calls[0][0]).toBe(path)
    const get = calls[0][1]
    expect(get).toMatchObject({ method: 'GET', cache: 'no-store', redirect: 'error' })
    expect(get.body).toBeUndefined()
    const expected = { Authorization: 'Bearer fixture', 'X-Project': 'billing', Accept: 'application/json' }
    expect(get.headers).toEqual(expected)
    get.headers.Authorization = 'Changed by a wrapper'
    loaded.workspace.theme = 'orchid'
    const saving = storage.save(loaded.workspace, loaded.version)
    loaded.workspace.theme = 'ocean'
    await expect(saving).resolves.toEqual({ status: 'saved', version: '"v2"' })
    const [url, put] = calls[1]
    expect(url).toBe(path)
    expect(put).toMatchObject({ method: 'PUT', cache: 'no-store', redirect: 'error' })
    expect(put.headers).toEqual({ ...expected, 'Content-Type': 'application/json', 'If-Match': tag })
    expect(JSON.parse(put.body!)).toEqual(local)
  })

  it('supports global fetch without capturing it during module import', async () => {
    const native = vi.fn<typeof fetch>(async () => reply(200, '"revision"'))
    vi.stubGlobal('fetch', native)
    try {
      const storage = createHttpWorkspaceStorage(path)
      await expect(storage.save(initial, '"base"')).resolves.toEqual({ status: 'saved', version: '"revision"' })
      expect(native).toHaveBeenCalledTimes(1)
      expect(native.mock.calls[0][0]).toBe(path)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each([409, 412])('loads the latest version exactly once after HTTP %s without retrying the draft', async status => {
    const { storage, calls } = mock(Response.json(initial, { status }), workspace(remote, '"v8"'))
    await expect(storage.save(local, '"v1"')).resolves.toEqual({
      status: 'conflict', current: { version: '"v8"', workspace: remote },
    })
    expect(calls.map(([, r]) => r.method)).toEqual(['PUT', 'GET'])
    expect(calls[1][1].headers.Authorization).toBe('Bearer fixture')
    expect(new Headers(calls[1][1].headers).has('If-Match')).toBe(false)
    expect(calls[1][1].cache).toBe('no-store')
  })

  it.each([401, 403])('distinguishes denied writes from failed loads on HTTP %s', async status => {
    const { storage, calls } = mock(reply(status), reply(status), reply(412), reply(status))
    await expect(storage.load()).rejects.toThrow(String(status))
    await expect(storage.save(local, '"v1"')).resolves.toEqual({ status: 'denied' })
    await expect(storage.save(local, '"v1"')).resolves.toEqual({ status: 'denied' })
    expect(calls.map(([, r]) => r.method)).toEqual(['GET', 'PUT', 'PUT', 'GET'])
  })

  it('rejects wildcard, weak, missing, combined and malformed tags before any write', async () => {
    const { storage, calls } = mock()
    for (const tag of [undefined, null, 5, '*', '', 'plain', 'W/"v1"', '"v1","v2"', '"v1" ', '"a b"', '"x\r\n"', '"中文"']) {
      await expect(storage.save(local, tag as string)).rejects.toThrow(/strong workspace ETag/)
    }
    await expect(storage.save({ ...initial, positions: [{ id: 'missing', x: 0, y: 0 }] }, '"v1"')).rejects.toThrow(TypeError)
    await expect(storage.save({ ...initial, routing: 'zigzag' } as never, '"v1"')).rejects.toThrow(TypeError)
    expect(calls).toHaveLength(0)
  })

  it('requires strong ETags for reads and writes, including conflict reloads', async () => {
    for (const tag of [undefined, '*', 'W/"v1"', '"a", "b"', 'v1']) {
      const { storage } = mock(reply(200, tag), reply(204, tag), reply(200, tag), reply(409), reply(200, tag))
      await expect(storage.load()).rejects.toThrow(/ETag/)
      for (let i = 0; i < 3; i++) await expect(storage.save(local, '"v1"')).rejects.toThrow(/ETag/)
    }
  })

  it('rejects invalid documents, partial reads, accepted-but-uncommitted writes and transport failures', async () => {
    const { storage, calls } = mock(
      workspace({ workspace: initial }), workspace({ ...initial, data: {} }),
      new Response('bad JSON', { headers: { ETag: '"v1"' } }),
      reply(206, '"v1"'), reply(404), reply(202, '"v2"'), reply(500), new Error('offline'),
      reply(412), workspace({ ...remote, nodeStyles: null }, '"v2"'),
    )
    for (const reason of [/schema/, /workspace/, /JSON/, /206/, /404/]) await expect(storage.load()).rejects.toThrow(reason)
    for (const reason of [/202/, /500/, /offline/, /workspace/]) {
      await expect(storage.save(local, '"v1"')).rejects.toThrow(reason)
    }
    expect(calls).toHaveLength(10)
  })

  it('keeps unsaved edits when an acknowledgement is invalid and requires explicit conflict resolution', async () => {
    const { storage, calls } = mock(workspace(), reply(204), reply(412), workspace(remote, '"v2"'), reply(204, '"v3"'))
    const sync = createWorkspaceSync(await storage.load(), storage)
    sync.edit(local)
    await sync.save()
    expect(sync.snapshot()).toMatchObject({ status: 'error', local, dirty: true, base: { version: '"v1"' } })
    await sync.save()
    expect(sync.snapshot()).toMatchObject({ status: 'conflict', local, remote: { version: '"v2"', workspace: remote } })
    sync.resolve(local)
    expect(calls).toHaveLength(4)
    await sync.save()
    expect(calls[4][1].headers['If-Match']).toBe('"v2"')
    expect(sync.snapshot()).toMatchObject({ status: 'ready', dirty: false, base: { version: '"v3"', workspace: local } })
  })

  it('rejects invalid options and case-insensitive conditional header overrides', () => {
    expect(() => createHttpWorkspaceStorage('  ')).toThrow(TypeError)
    for (const options of [null, [], { fetch: 'fetch' }, { headers: null }, { headers: ['x'] }]) {
      expect(() => createHttpWorkspaceStorage(path, options as never)).toThrow(TypeError)
    }
    for (const name of ['if-match', 'IF-MATCH', 'If-None-Match', 'If-Modified-Since', 'Content-Type', 'accept', 'Invalid Header']) {
      expect(() => createHttpWorkspaceStorage(path, { headers: { [name]: '*' } })).toThrow(TypeError)
    }
    expect(() => createHttpWorkspaceStorage(path, { headers: { A: 'a\r\nIf-Match: *' } })).toThrow(TypeError)
  })
})
