import type { StrataData } from './types.js'
import type { WorkspacePosition } from './workspace.js'
import {
  workspaceCoordinates, workspaceLayoutInput, workspacePositions,
  type WorkspaceLayoutInput, type WorkspaceLayoutOptions,
} from '@dtjoy-graph/layout/workspace'
import type { LayoutReply, LayoutRequest } from './workspace-layout.worker.js'

// Keep the headless declaration usable with an ES-only TypeScript lib.
type BrowserWorker = typeof globalThis extends { Worker: { prototype: infer W } } ? W : never

export interface WorkspaceLayoutRunnerOptions {
  /** Create a fresh, dedicated workspace layout worker. Omit to run locally. */
  createWorker?: () => BrowserWorker
  /** Time allowed for a worker response in milliseconds. Defaults to 30,000. */
  timeoutMs?: number
}

export interface WorkspaceLayoutResult {
  /** Centres in the original node order, as returned by layoutWorkspace. */
  positions: Map<string, WorkspacePosition>
  /** Where the requested layout was computed. */
  engine: 'worker' | 'main'
}

export interface WorkspaceLayoutRunner {
  /** Capture a graph snapshot. Superseded or disposed requests reject with AbortError. */
  run(data: StrataData, options?: WorkspaceLayoutOptions): Promise<WorkspaceLayoutResult>
  /** Cancel any pending request and release the worker. Safe to call repeatedly. */
  dispose(): void
}

interface Job {
  id: number
  resolve(result: WorkspaceLayoutResult): void
  reject(error: unknown): void
  timer?: ReturnType<typeof setTimeout>
}

function aborted() {
  const error = new Error('Workspace layout cancelled')
  error.name = 'AbortError'
  return error
}

/**
 * Create a latest-request-wins runner. A healthy worker is reused between completed runs.
 * A failed or unresponsive worker is retired and this runner continues on the main thread.
 */
export function createWorkspaceLayoutRunner(options: WorkspaceLayoutRunnerOptions = {}): WorkspaceLayoutRunner {
  const { createWorker, timeoutMs = 30_000 } = options
  if (createWorker !== undefined && typeof createWorker !== 'function') throw new TypeError('Invalid workspace worker factory')
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) throw new RangeError('Invalid workspace worker timeout')

  let worker: Worker | undefined
  let active: Job | undefined
  let sequence = 0
  let disposed = false
  let local = !createWorker

  function retire() {
    const w = worker
    worker = undefined
    w?.terminate()
  }

  function finish(job: Job) {
    if (active !== job) return false
    active = undefined
    if (job.timer !== undefined) clearTimeout(job.timer)
    if (worker) {
      worker.onmessage = null
      worker.onmessageerror = null
      worker.onerror = null
    }
    return true
  }

  function cancel() {
    const job = active
    if (!job || !finish(job)) return
    // Terminate actual work rather than letting an obsolete layout block the queue.
    if (job.timer !== undefined) retire()
    job.reject(aborted())
  }

  function dispatch(job: Job, input: WorkspaceLayoutInput) {
    if (active !== job) return
    function main() {
      if (!finish(job)) return
      retire()
      try {
        job.resolve({ engine: 'main', positions: workspacePositions(input.ids, workspaceCoordinates(input)) })
      } catch (error) {
        job.reject(error)
      }
    }
    if (local || !createWorker) return main()
    function fallback() {
      if (active !== job) return
      local = true
      main()
    }
    try {
      const w = worker ?? createWorker()
      if (!w || typeof w.terminate !== 'function' || typeof w.postMessage !== 'function') throw new TypeError('Invalid workspace worker')
      if (active !== job) {
        w.terminate()
        return
      }
      worker = w
      w.onmessage = ({ data }: MessageEvent<LayoutReply>) => {
        if (active !== job || (data && Number.isSafeInteger(data.id) && data.id < job.id)) return
        if (data?.id !== job.id || !('coordinates' in data)) return fallback()
        try {
          const positions = workspacePositions(input.ids, data.coordinates)
          if (finish(job)) job.resolve({ positions, engine: 'worker' })
        } catch {
          fallback()
        }
      }
      w.onerror = event => {
        event.preventDefault?.()
        fallback()
      }
      w.onmessageerror = fallback
      job.timer = setTimeout(fallback, timeoutMs)
      // Retain the compact index buffer for fallback. Only the response transfers ownership.
      w.postMessage({ id: job.id, input } satisfies LayoutRequest)
    } catch {
      fallback()
    }
  }

  return {
    run(data, options) {
      if (disposed) return Promise.reject(aborted())
      cancel()
      return new Promise((resolve, reject) => {
        const job = { id: ++sequence, resolve, reject }
        active = job
        try {
          const input = workspaceLayoutInput(data, options)
          // Coalesce same-turn changes before creating a worker or starting local computation.
          queueMicrotask(() => dispatch(job, input))
        } catch (error) {
          if (finish(job)) reject(error)
        }
      })
    },
    dispose() {
      disposed = true
      cancel()
      retire()
    },
  }
}
