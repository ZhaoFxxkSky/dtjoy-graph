import type { StrataData } from '@dtjoy-graph/model'
import type { GraphPluginContext } from '../plugins/types.js'
import { mergeFragment, retainBranches, type Branch } from './merge.js'
import type { GraphExpansion, GraphExpansionOptions } from './types.js'

interface Job {
  controller: AbortController
  promise: Promise<boolean>
}

/** All ownership is local to one plugin installation, shared by its viewers. */
type Settings = GraphExpansionOptions & { maxNodes: number; maxRelations: number }

export function expansionSession(ctx: GraphPluginContext, { load, canExpand, maxNodes, maxRelations }: Settings) {
  let base = ctx.getSnapshot().data
  let current = base
  let branches = new Map<string, Branch>()
  const jobs = new Map<string, Job>()
  const errors = new Map<string, unknown>()

  function stop(id: string) {
    const job = jobs.get(id)
    if (!job) return false
    jobs.delete(id)
    job.controller.abort()
    return true
  }

  function reset(data: StrataData) {
    base = current = data
    branches.clear()
    errors.clear()
    for (const id of [...jobs.keys()]) stop(id)
  }

  ctx.onChange(({ current: state, changed }) => {
    if (!changed.includes('data')) return
    // External edits establish a new baseline even if every id is unchanged.
    if (state.data !== current) return reset(state.data)
    for (const id of errors.keys()) if (!ctx.has('node', id)) errors.delete(id)
    for (const id of jobs.keys()) if (!ctx.has('node', id)) stop(id)
  })
  ctx.onDispose(() => reset(ctx.getSnapshot().data))

  function publish(data: StrataData, next: Map<string, Branch>) {
    const previous = branches
    branches = next
    if (current === data) return ctx.refresh()
    const old = current
    current = data
    try {
      ctx.update({ data })
    } finally {
      // Validation may reject a commit. A subscriber throwing after commit must
      // leave the ownership map aligned with the data already visible to users.
      if (ctx.getSnapshot().data === old) {
        current = old
        branches = previous
      }
    }
  }

  function eligible(id: string) {
    return !ctx.signal.aborted && ctx.has('node', id) && !branches.has(id) &&
      (canExpand?.(id, ctx.getSnapshot()) ?? true)
  }

  async function request(id: string, controller: AbortController) {
    const { signal } = controller
    const state = ctx.getSnapshot()
    // Defer user code until the job and its shared promise have been registered.
    await Promise.resolve()
    try {
      if (signal.aborted) return false
      ctx.refresh()
      if (signal.aborted) return false
      const cancelled = new Promise<null>(resolve => {
        signal.addEventListener('abort', () => resolve(null), { once: true })
      })
      const fragment = await Promise.race([load(id, { state, signal }), cancelled])
      if (signal.aborted) return false
      if (!eligible(id)) {
        jobs.delete(id)
        ctx.refresh()
        return false
      }
      if (fragment === null) throw new TypeError('Expected a graph fragment')
      const result = mergeFragment(current, fragment, maxNodes, maxRelations)
      jobs.delete(id)
      publish(result.data, new Map(branches).set(id, result.branch))
      return true
    } catch (error) {
      if (signal.aborted) return false
      jobs.delete(id)
      if (!branches.has(id)) {
        errors.set(id, error)
        ctx.refresh()
      }
      throw error
    }
  }

  function expand(id: string) {
    const existing = jobs.get(id)
    if (existing) return existing.promise
    try {
      if (!eligible(id)) return Promise.resolve(false)
    } catch (error) { return Promise.reject(error) }
    errors.delete(id)
    const controller = new AbortController()
    const promise = request(id, controller)
    jobs.set(id, { controller, promise })
    return promise
  }

  function cancel(id: string) {
    if (!stop(id)) return false
    ctx.refresh()
    return true
  }

  function collapse(id: string) {
    if (!branches.has(id)) return cancel(id)
    const next = new Map(branches)
    next.delete(id)
    publish(retainBranches(base, current, next), next)
    return true
  }

  function collapseAll() {
    if (!branches.size && !jobs.size && !errors.size) return false
    for (const id of [...jobs.keys()]) stop(id)
    errors.clear()
    publish(base, new Map())
    return true
  }

  const api: GraphExpansion = {
    get expandedIds() { return [...branches.keys()] },
    get loadingIds() { return [...jobs.keys()] },
    status: id => jobs.has(id) ? 'loading' : branches.has(id) ? 'expanded' : errors.has(id) ? 'error' : 'idle',
    error: id => errors.get(id),
    expand, cancel, collapse, collapseAll,
  }
  return { api: Object.freeze(api), eligible, hasWork: () => !!(jobs.size || branches.size || errors.size) }
}
