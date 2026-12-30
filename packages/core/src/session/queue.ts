import type { WorkspaceSessionOptions, WorkspaceSessionState } from './types.js'

type Task = () => Promise<void>

/** One in-flight I/O operation. A notification during that operation
 * requests one trailing read, even if the current operation is a read. */
export function requestQueue(io: { save: Task, refresh: Task }, snapshot: () => WorkspaceSessionState) {
  let flight: Promise<WorkspaceSessionState> | undefined
  let unsubscribe: (() => void) | undefined
  let closed = false, queued = false

  function run(action: Task): Promise<WorkspaceSessionState> {
    if (closed) return Promise.resolve(snapshot())
    if (flight) return flight
    if (action === io.refresh) queued = false
    // Publish the promise before starting the task. A synchronous listener
    // can call save or refresh from the first status change.
    let begin!: (work: Promise<void>) => void
    const pending = new Promise<void>(resolve => { begin = resolve })
    flight = pending.finally(() => {
      flight = undefined
      if (queued) queueMicrotask(drain)
    }).then(snapshot)
    begin(action())
    return flight
  }

  function drain() {
    return queued && !flight ? run(io.refresh) : flight
  }
  function invalidate() {
    if (closed || queued) return
    queued = true
    if (!flight) queueMicrotask(drain)
  }

  return {
    get pending() { return flight },
    drain,
    save: () => run(io.save),
    refresh: () => run(io.refresh),
    watch(subscribe: NonNullable<WorkspaceSessionOptions['watch']>) {
      const stop = subscribe(invalidate)
      if (typeof stop !== 'function') throw new TypeError('A workspace watcher must return an unsubscribe function')
      unsubscribe = stop
    },
    dispose() {
      closed = true
      queued = false
      unsubscribe?.()
    },
  }
}
