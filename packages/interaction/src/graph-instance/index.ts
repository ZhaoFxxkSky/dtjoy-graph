import type { StrataData } from '@dtjoy-graph/model'
import { indexGraph, nextState, type GraphNavigation, type GraphState, type GraphUpdate } from './state.js'

export type { GraphNavigation, GraphState, GraphUpdate }
const fields = ['data','mode','selectedIds','edgeId','filter','collapsedIds'] as const

export interface GraphChange {
  readonly previous: GraphState
  readonly current: GraphState
  readonly changed: readonly (typeof fields)[number][]
  readonly source: 'api' | 'canvas'
}

export interface GraphInstance {
  /** Stable between commits. The host must treat graph data as immutable. */
  getSnapshot(): GraphState
  /** Check membership in the current source without scanning or changing the selection. */
  has(kind: 'node' | 'edge', id: string): boolean
  /** Publish one atomic change. Unknown or removed ids are dropped. */
  update(patch: GraphUpdate, source?: GraphChange['source']): GraphState
  /** Called synchronously once per commit. Returns an unsubscribe function. */
  subscribe(listener: (event: GraphChange) => void): () => void
}

/** Framework-independent graph state, usable before a renderer is mounted. */
export function createGraphInstance(data: StrataData, initial: Partial<GraphNavigation> = {}): GraphInstance {
  let index = indexGraph(data)
  let current = nextState(data,index,initial)
  const listeners = new Set<(event: GraphChange) => void>()
  let publishing = false

  function update(patch: GraphUpdate, source: GraphChange['source'] = 'api') {
    if (publishing) throw new Error('Cannot update a graph during publication')
    publishing = true
    try {
      const previous = current
      const { data = previous.data } = patch
      const nextIndex = data === previous.data ? index : indexGraph(data)
      const next = nextState(data,nextIndex,patch,previous)
      const changed = fields.filter(key => next[key] !== previous[key])
      if (!changed.length) return previous

      index = nextIndex
      current = next
      const event = Object.freeze({ previous, current, changed:Object.freeze(changed), source })
      const errors: unknown[] = []
      for (const listener of [...listeners]) {
        try { listener(event) } catch (error) { errors.push(error) }
      }
      if (errors.length) throw new AggregateError(errors,'Graph listeners failed after publication')
      return current
    } finally {
      publishing = false
    }
  }
  function subscribe(listener: (event: GraphChange) => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  const has = (kind: 'node' | 'edge', id: string) => (kind === 'node' ? index.nodes : index.edges).has(id)
  return Object.freeze({ getSnapshot:() => current, has, update, subscribe })
}
