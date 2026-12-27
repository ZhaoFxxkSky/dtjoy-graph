import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace } from './workspace.js'
import type { WorkspaceStorage, WorkspaceVersion } from './workspace-sync.js'

// Structural types keep the headless entry usable without the DOM library.
interface WorkspaceRequest {
  method: 'GET' | 'PUT'
  headers: Record<string, string>
  cache: 'no-store'
  redirect: 'error'
  body?: string
}

interface WorkspaceResponse {
  status: number
  headers: { get(name: string): string | null }
  json(): Promise<unknown>
  body?: { cancel(): Promise<void> } | null
}

export interface HttpWorkspaceStorageOptions {
  /** Defaults to the global fetch. Wrappers can inject fresh credentials or a timeout. */
  fetch?: (url: string, init: WorkspaceRequest) => Promise<WorkspaceResponse>
  /** Extra request headers, copied once. Conditional and JSON headers are reserved. */
  headers?: Readonly<Record<string, string>>
}

// A single opaque strong entity-tag, including the quotes. Wildcards, weak
// validators and comma-separated lists cannot safely identify a single version.
function version(value: string | null): string {
  if (typeof value !== 'string' || !/^"[\x21\x23-\x7e\x80-\xff]*"$/.test(value)) {
    throw new TypeError('Expected a single strong workspace ETag')
  }
  return value
}

function snapshot(input: unknown): GraphWorkspace {
  const { data, view } = readGraphWorkspace(input)
  return createGraphWorkspace(data, view)
}

function denied(status: number): status is 401 | 403 {
  return status === 401 || status === 403
}

/**
 * Store one workspace-v1 document at an HTTP endpoint. GET requires 200 with
 * the document and a strong ETag. PUT sends that exact tag in If-Match and
 * requires 200 or 204 with a strong ETag. Conflicts trigger one fresh GET,
 * never an automatic retry. Write access failures return denied.
 */
export function createHttpWorkspaceStorage(url: string, options: HttpWorkspaceStorageOptions = {}): WorkspaceStorage {
  if (typeof url !== 'string' || !url.trim()) throw new TypeError('Expected a workspace URL')
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Invalid workspace HTTP options')
  const { fetch: request = (url, init) => globalThis.fetch(url, init), headers = {} } = options
  if (typeof request !== 'function') throw new TypeError('Expected a workspace fetch function')
  if (!headers || typeof headers !== 'object' ||
    (Object.getPrototypeOf(headers) !== Object.prototype && Object.getPrototypeOf(headers) !== null)) {
    throw new TypeError('Expected workspace header values')
  }
  const extra = { ...headers }
  for (const [name, value] of Object.entries(extra)) {
    if (!/^[!#$%&'*+.^_\x60|~\w-]+$/.test(name) || typeof value !== 'string' || /[\x00-\x08\x0a-\x1f\x7f]/.test(value)) {
      throw new TypeError('Invalid workspace request header')
    }
    if (/^(accept$|content-type$|content-length$|if-)/i.test(name)) throw new TypeError('Reserved workspace request header')
  }

  async function read(): Promise<WorkspaceVersion | 401 | 403> {
    const reply = await request(url, {
      method: 'GET', cache: 'no-store', redirect: 'error', headers: { ...extra, Accept: 'application/json' },
    })
    if (reply.status !== 200) {
      void reply.body?.cancel().catch(() => {})
      if (denied(reply.status)) return reply.status
      throw new Error('Workspace GET failed: HTTP ' + reply.status)
    }
    let tag: string
    try {
      tag = version(reply.headers.get('ETag'))
    } catch (cause) {
      void reply.body?.cancel().catch(() => {})
      throw cause
    }
    const workspace = await reply.json().catch(() => { throw new TypeError('Invalid workspace JSON response') })
    return { version: tag, workspace: snapshot(workspace) }
  }

  return {
    async load() {
      const result = await read()
      if (typeof result === 'number') throw new Error('Workspace GET denied: HTTP ' + result)
      return result
    },
    async save(workspace, expectedVersion) {
      const tag = version(expectedVersion)
      const reply = await request(url, {
        method: 'PUT', cache: 'no-store', redirect: 'error',
        headers: { ...extra, Accept: 'application/json', 'Content-Type': 'application/json', 'If-Match': tag },
        body: JSON.stringify(snapshot(workspace)),
      })
      void reply.body?.cancel().catch(() => {})
      if (denied(reply.status)) return { status: 'denied' }
      if (reply.status === 409 || reply.status === 412) {
        const current = await read()
        return typeof current === 'number' ? { status: 'denied' } : { status: 'conflict', current }
      }
      if (reply.status !== 200 && reply.status !== 204) throw new Error('Workspace PUT failed: HTTP ' + reply.status)
      return { status: 'saved', version: version(reply.headers.get('ETag')) }
    },
  }
}
