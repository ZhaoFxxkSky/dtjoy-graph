import { busy, type Replica } from '../workspace-replica.js'
import type { WorkspaceSessionOptions } from './types.js'

function duration(value: number, minimum: number) {
  if (!Number.isSafeInteger(value) || value < minimum || value > 2_147_483_647) {
    throw new RangeError('Invalid workspace autosave delay')
  }
  return value
}

/** No timer or write on mount. The caller handles explicit saves and disposal. */
export function autosave(options: WorkspaceSessionOptions['autosave'], save: () => void) {
  if (options !== undefined && options !== false && (!options || typeof options !== 'object' || Array.isArray(options))) {
    throw new TypeError('Invalid workspace autosave settings')
  }
  const delay = duration(options ? options.delayMs ?? 800 : 800, 0)
  const limit = duration(options ? options.maxWaitMs ?? Math.max(delay, 10_000) : 10_000, delay)
  let timer: ReturnType<typeof setTimeout> | undefined
  let start: number | undefined

  function clear() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  function cancel() {
    clear()
    start = undefined
  }

  function update(next: Replica, edited: boolean) {
    if (!options) return
    // An undo to the old base can still be dirty against an in-flight write.
    // Remember it until we know which snapshot the adapter accepted.
    if (next.remote || (!busy(next) && (next.status !== 'ready' || next.local === next.base.workspace))) {
      return cancel()
    }
    if (!edited && start === undefined) return
    const now = Date.now()
    start ??= now
    clear()
    if (!busy(next)) timer = setTimeout(save, Math.max(0, Math.min(delay, start + limit - now)))
  }
  return { update, cancel, get scheduled() { return start !== undefined } }
}
