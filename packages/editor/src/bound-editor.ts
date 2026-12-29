import type { GraphInstance, GraphState } from '@dtjoy-graph/interaction'
import type { StrataData } from '@dtjoy-graph/model'
import { applyBatch, copy, editOptions, snapshot, type GraphEdit, type GraphEditorOptions } from './editor.js'
import { WorkspaceHistoryError } from './history-error.js'

/** Optional selection to publish with a changed batch. An empty array clears selection. */
export type GraphEditSelection =
  | { selectedIds: readonly string[]; edgeId?: never }
  | { edgeId: string | null; selectedIds?: never }

export interface BoundGraphEditor {
  /** The graph receiving this editor's transactions. */
  readonly instance: GraphInstance
  readonly canUndo: boolean
  readonly canRedo: boolean
  /** Publish data and optional selection in a single graph revision. No-op batches leave selection alone. */
  apply(edit: GraphEdit | readonly GraphEdit[], selection?: GraphEditSelection): GraphState
  /** Restore the data and selection from before the batch. */
  undo(): GraphState
  /** Restore the data and selection from before undo. */
  redo(): GraphState
}

type Frame = Pick<GraphState, 'data' | 'selectedIds' | 'edgeId' | 'collapsedIds'>
type Command =
  | { kind: 'apply'; edit: GraphEdit | readonly GraphEdit[]; selection?: GraphEditSelection }
  | { kind: 'undo' | 'redo' }

interface History {
  data: StrataData
  past: Frame[]
  future: Frame[]
}

/**
 * Bind a single writer to a shared graph. Replacing data outside this editor starts a
 * new history. Navigation stays independent. Like GraphInstance.update, a committed
 * change survives subscriber errors. No subscription or disposal is required.
 */
export function bindGraphEditor(graph: GraphInstance, options: GraphEditorOptions = {}): BoundGraphEditor {
  const { historyLimit, beforeCommit } = editOptions(options)
  let history: History | undefined
  let busy = false

  function current() {
    const state = graph.getSnapshot()
    if (history && history.data !== state.data) history = undefined
    return state
  }

  function change(command: Command) {
    if (busy) throw new WorkspaceHistoryError('busy')
    busy = true
    try {
      const state = current()
      const previous = history
      const past = previous?.past ?? []
      const future = previous?.future ?? []
      if (!previous && command.kind !== 'apply') return state
      // Only the first edit of a host graph needs a private copy.
      const data = previous?.data ?? snapshot(copy(state.data))
      const frame = { data, selectedIds: state.selectedIds, edgeId: state.edgeId, collapsedIds: state.collapsedIds }
      let pending: History
      let focus: GraphEditSelection | Frame | undefined
      if (command.kind === 'apply') {
        const next = applyBatch(data, command.edit, beforeCommit)
        if (graph.getSnapshot() !== state) throw new WorkspaceHistoryError('stale')
        if (next === data) return state
        pending = { data: next, past: historyLimit ? [...past, frame].slice(-historyLimit) : [], future: [] }
        focus = command.selection
      } else {
        const undo = command.kind === 'undo'
        focus = (undo ? past : future).at(-1)
        if (!focus) return state
        pending = undo
          ? { data: focus.data, past: past.slice(0, -1), future: [...future, frame] }
          : { data: focus.data, past: [...past, frame], future: future.slice(0, -1) }
      }

      // Only recover folds that disappeared with a deleted parent or its last
      // child. Navigation on branches that still exist belongs to the user.
      let collapsedIds: readonly string[] | undefined
      if (focus && 'collapsedIds' in focus && focus.collapsedIds.length) {
        const parents = new Set(state.data.nodes.map(node => node.parent))
        collapsedIds = [...state.collapsedIds, ...focus.collapsedIds.filter(id => !parents.has(id))]
      }
      const patch = { data: pending.data, selectedIds: focus?.selectedIds, edgeId: focus?.edgeId, collapsedIds }
      // Synchronous subscribers must already see the correct undo and redo flags.
      history = pending
      try {
        return graph.update(patch)
      } finally {
        // A rejected publication leaves the graph untouched. A listener can also throw
        // after a successful publication, in which case history must stay committed.
        if (graph.getSnapshot() === state) history = previous
      }
    } finally {
      busy = false
    }
  }

  return {
    instance: graph,
    get canUndo() { current(); return !!history?.past.length },
    get canRedo() { current(); return !!history?.future.length },
    apply: (edit, selection) => change({ kind:'apply', edit, selection }),
    undo: () => change({ kind:'undo' }),
    redo: () => change({ kind:'redo' }),
  }
}
