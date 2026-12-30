import {
  createGraphEditor, WorkspaceHistoryError, type BoundGraphEditor, type GraphEdit, type GraphEditSelection,
} from '@dtjoy-graph/editor'
import type { GraphInstance, GraphState } from '@dtjoy-graph/interaction'
import type { GraphPlugin } from '@dtjoy-graph/interaction/plugins'
import { relationId } from '@dtjoy-graph/model'
import type { WorkspaceSelectionResult } from '../workspace-selection/index.js'
import type { WorkspaceEdgeResult } from '../workspace-edge/edit.js'
import { createGraphWorkspace, readGraphWorkspace, type GraphWorkspace, type WorkspacePosition, type WorkspaceView } from '../workspace.js'
import { candidate, capture, restore, type Frame } from './state.js'

type Positions = Map<string, WorkspacePosition>
type Edits = GraphEdit | readonly GraphEdit[]

export interface WorkspaceEditorOptions {
  /** Initial overrides, copied through the workspace-v1 codec. */
  view?: Partial<WorkspaceView>
  /** Maximum transactions kept for undo. Defaults to 20. Zero disables history. */
  historyLimit?: number
  shortcuts?: boolean
  /** Synchronous permission policy. Also checked on undo and redo. */
  canEdit?(state: GraphState): boolean
}

export interface WorkspaceEditor extends BoundGraphEditor {
  /** Independent of navigation and graph revisions. */
  readonly revision: number
  /** Compare with the last acknowledged workspace, including across undo. */
  readonly dirty: boolean
  /** After persistence succeeds, acknowledge exactly the revision sent. */
  markSaved(expectedRevision: number): void
  readonly writable: boolean
  /** Stable rendering snapshot. Treat its maps as read-only. */
  getSnapshot(): WorkspaceView
  subscribe(listener: () => void): () => void
  /** Detached, portable graph and view. Does not include undo history. */
  snapshot(): GraphWorkspace
  /** Publish a view patch, optionally together with graph edits, as one operation. */
  commit(patch: Partial<WorkspaceView>, edits?: Edits, selection?: GraphEditSelection): GraphState
  onPositions(points: Positions | null): void
  onSelectionEdit(edit: WorkspaceSelectionResult): void
  onEdgeEdit(edit: WorkspaceEdgeResult): void
}

interface History {
  file: GraphWorkspace
  encoded: string
  past: Frame[]
  future: Frame[]
  view: WorkspaceView
  revision: number
}

function history(file: GraphWorkspace, revision = 0, past: Frame[] = [], future: Frame[] = [],
  encoded = JSON.stringify(file)): History {
  return { file, encoded, revision, past, future, view: readGraphWorkspace(file).view }
}

/** One writer for canvas and graph transactions. Navigation and cameras are
 * deliberately outside the stack. Replacing data externally starts a new stack. */
export function workspaceEditorPlugin(instance: GraphInstance, options: WorkspaceEditorOptions = {}): GraphPlugin<WorkspaceEditor> {
  return bindWorkspaceEditor(instance, options)
}

/** Private link for the session entry. Only validated, canonical files cross it. */
interface WorkspaceOwner {
  readonly saved: string
  changed(local: string): void
  connect(read: () => string, accept: (local: string, reset: boolean) => void,
    restore: (local: string, check: () => void) => void): void
}

export function bindWorkspaceEditor(instance: GraphInstance, options: WorkspaceEditorOptions, owner?: WorkspaceOwner): GraphPlugin<WorkspaceEditor> {
  const { historyLimit = 20, shortcuts = true, canEdit } = options
  if (!Number.isSafeInteger(historyLimit) || historyLimit < 0) throw new RangeError('Invalid history limit')
  return {
    name: 'workspaceEditor',
    install(ctx) {
      const initial = instance.getSnapshot()
      if (initial !== ctx.getSnapshot()) throw new TypeError('Workspace editor belongs to another graph')
      let current = history(createGraphWorkspace(initial.data, options.view))
      let saved = current.encoded
      let busy = false
      let publishing = false
      const listeners = new Set<() => void>()
      const allowed = (state: GraphState) => !ctx.signal.aborted && state.mode === '2d' && !state.filter &&
        (!canEdit || canEdit(state) === true)

      function notify(refresh: boolean) {
        owner?.changed(current.encoded)
        const errors: unknown[] = []
        for (const fn of [...listeners]) {
          try { fn() } catch (error) { errors.push(error) }
        }
        if (refresh) {
          try { ctx.refresh() } catch (error) { errors.push(error) }
        }
        if (errors.length) throw new AggregateError(errors, 'Workspace listeners failed after publication')
      }
      ctx.onDispose(() => listeners.clear())
      ctx.onChange(event => {
        if (publishing || !event.changed.includes('data')) return
        current = history(candidate(current.file, event.current.data), current.revision + 1)
        notify(false)
      })

      function publish(state: GraphState, next: History, selection?: GraphEditSelection | ReturnType<typeof restore>) {
        const previous = current
        current = next
        if (next.file.data === previous.file.data) {
          notify(true)
          return state
        }
        publishing = true
        try {
          return ctx.update({
            data: readGraphWorkspace(next.file).data,
            selectedIds: selection?.selectedIds,
            edgeId: selection?.edgeId,
            collapsedIds: selection && 'collapsedIds' in selection ? selection.collapsedIds : undefined,
          })
        } finally {
          publishing = false
          // Graph listeners may throw after a successful commit. Only revert
          // when the instance rejected publication before changing its state.
          if (instance.getSnapshot() === state) current = previous
          else notify(false)
        }
      }

      function exclusive<T>(work: () => T) {
        if (busy) throw new WorkspaceHistoryError('busy')
        busy = true
        try { return work() } finally { busy = false }
      }

      function checkCurrent(state: GraphState) {
        if (ctx.signal.aborted || state !== instance.getSnapshot()) throw new WorkspaceHistoryError('stale')
      }

      function transaction(change: 'undo' | 'redo' | ((file: GraphWorkspace) => GraphWorkspace),
        selection?: GraphEditSelection) {
        return exclusive(() => {
          const state = instance.getSnapshot()
          if (!allowed(state)) throw new WorkspaceHistoryError('denied')
          checkCurrent(state)
          const { file, revision, past, future } = current
          const previous = capture(file, state)
          if (typeof change !== 'function') {
            const undo = change === 'undo'
            const target = (undo ? past : future).at(-1)
            if (!target) return state
            const next = history(target.file, revision + 1,
              undo ? past.slice(0, -1) : [...past, previous],
              undo ? [...future, previous] : future.slice(0, -1))
            return publish(state, next, restore(target, state))
          }
          const next = change(file)
          checkCurrent(state)
          const encoded = JSON.stringify(next)
          if (encoded === current.encoded) return state
          const retained = historyLimit ? [...past, previous].slice(-historyLimit) : []
          return publish(state, history(next, revision + 1, retained, [], encoded), selection)
        })
      }

      function apply(patch?: Partial<WorkspaceView>, edits?: Edits, selection?: GraphEditSelection) {
        return transaction(file => {
          let data = file.data
          if (edits !== undefined) {
            const editor = createGraphEditor(data, { historyLimit: 0 })
            const before = editor.data
            const changed = editor.apply(edits)
            if (changed !== before) data = changed
          }
          return candidate(file, data, patch)
        }, selection)
      }

      // 仅还原视图时复用图对象，避免还原或撤销触发整图重建。
      function unpack(local: string) {
        const file = JSON.parse(local) as GraphWorkspace
        if (JSON.stringify(file.data) === JSON.stringify(current.file.data)) file.data = current.file.data
        return file
      }

      // A remote replacement starts a new history. A save acknowledgement
      // changes only the comparison baseline and preserves both stacks.
      owner?.connect(() => current.encoded, (local, reset) => exclusive(() => {
        if (ctx.signal.aborted) throw new WorkspaceHistoryError('stale')
        if (!reset && local === current.encoded) return notify(true)
        publish(instance.getSnapshot(), history(unpack(local), current.revision + 1, [], [], local))
      }), (local, check) => transaction(() => {
        // 权限回调可能同步触发刷新或关闭会话，真正写入前需要再次核对。
        check()
        return unpack(local)
      }))

      const api: WorkspaceEditor = {
        instance,
        get writable() { return allowed(ctx.getSnapshot()) },
        get revision() { return current.revision },
        get dirty() { return (owner?.saved ?? saved) !== current.encoded },
        markSaved: expected => exclusive(() => {
          if (ctx.signal.aborted || current.revision !== expected) throw new WorkspaceHistoryError('stale')
          if (owner) throw new WorkspaceHistoryError('denied')
          if (saved === current.encoded) return
          saved = current.encoded
          notify(true)
        }),
        get canUndo() { return current.past.length > 0 },
        get canRedo() { return current.future.length > 0 },
        getSnapshot: () => current.view,
        subscribe(fn) {
          if (!ctx.signal.aborted) listeners.add(fn)
          return () => { listeners.delete(fn) }
        },
        snapshot: () => structuredClone(current.file),
        apply: (edits, selection) => apply(undefined, edits, selection),
        commit: apply,
        undo: () => transaction('undo'),
        redo: () => transaction('redo'),
        onPositions: points => apply({ positions: points ?? new Map() }),
        onSelectionEdit: result => apply(result.changes),
        onEdgeEdit(result) {
          const { data } = instance.getSnapshot()
          const edits: GraphEdit[] = []
          for (const id of result.changedIds) {
            const edge = result.data.relations.find(row => relationId(row) === id)
            if (!edge || !instance.has('edge', id)) throw new WorkspaceHistoryError('stale')
            if (data !== result.data) {
              const { source, target, sourcePort, targetPort } = edge
              edits.push({ type: 'updateRelation', id, changes: { source, target, sourcePort, targetPort } })
            }
          }
          apply({ edgeStyles: result.edgeStyles }, edits.length ? edits : undefined)
        },
      }
      for (const undo of [true, false]) {
        ctx.command({
          id: undo ? 'workspace.undo' : 'workspace.redo',
          label: undo ? { en: 'Undo', 'zh-CN': '撤销' } : { en: 'Redo', 'zh-CN': '重做' },
          shortcut: shortcuts ? undo ? 'Mod+Z' : 'Mod+Shift+Z' : undefined,
          toolbar: true,
          enabled: state => allowed(state) && (undo ? api.canUndo : api.canRedo),
          run: () => undo ? api.undo() : api.redo(),
        })
      }
      return Object.freeze(api)
    },
  }
}
