import type { GraphState } from '@dtjoy-graph/interaction'
import type { GraphCommandTarget, GraphPlugin } from '@dtjoy-graph/interaction/plugins'
import type { BoundGraphEditor, GraphEditSelection } from '../bound-editor.js'
import type { GraphEdit } from '../editor.js'
import { GraphContainerError, planGraphContainer, type GraphContainerEdit } from './plan.js'

export * from './plan.js'

export interface GraphContainerOptions {
  /** Include undo and redo for the shared editor, including non-container transactions. */
  history?: boolean
  /** Disable built-in shortcuts when the application owns those chords. */
  shortcuts?: boolean
  /** Defaults to the GraphCanvas capacity of 60 nodes. */
  maxNodes?: number
  /** Additional application permission check. Keep this predicate pure. */
  canEdit?(state: GraphState): boolean
}

type Positions = Map<string, { x: number; y: number }>
/** A workspace writer may publish the final coordinates with the graph batch. */
interface ContainerEditor extends BoundGraphEditor {
  readonly writable?: boolean
  commit?(patch: { positions: Positions }, edits: readonly GraphEdit[], selection: GraphEditSelection): GraphState
}

export interface GraphContainers {
  readonly instance: BoundGraphEditor['instance']
  readonly editor: BoundGraphEditor
  /** Reject stale data snapshots and drags that outlive the plugin. */
  isCurrent(data: GraphState['data']): boolean
  canApply(edit: GraphContainerEdit): boolean
  /** Commits the structure and the resulting selection together. */
  apply(edit: GraphContainerEdit, positions?: Positions): GraphState
}

function visible(state: GraphState, ids: readonly string[]) {
  if (!state.collapsedIds.length) return true
  const parents = new Map(state.data.nodes.map(node => [node.id, node.parent]))
  const hidden = new Set(state.collapsedIds)
  for (const id of ids) {
    for (let key = parents.get(id); key !== undefined; key = parents.get(key)) {
      if (hidden.has(key)) return false
    }
  }
  return true
}

/** Install commands on the host bound to this editor. No data or history is kept in the plugin. */
export function graphContainerPlugin(editor: ContainerEditor, options: GraphContainerOptions = {}): GraphPlugin<GraphContainers> {
  const { shortcuts = true, history = false, maxNodes = 60, canEdit } = options
  if (!Number.isSafeInteger(maxNodes) || maxNodes < 1) throw new RangeError('Invalid container node limit')
  return {
    name: 'containers',
    install(ctx) {
      if (editor.instance.getSnapshot() !== ctx.getSnapshot()) throw new TypeError('Container editor belongs to another graph')
      function allowed(state: GraphState) {
        return !ctx.signal.aborted && editor.writable !== false && state.mode === '2d' && !state.filter && (!canEdit || canEdit(state))
      }
      function plan(edit: GraphContainerEdit) {
        const state = ctx.getSnapshot()
        if (!allowed(state) || state !== ctx.getSnapshot()) throw new GraphContainerError('blocked')
        if (edit.action === 'group' && state.data.nodes.length >= maxNodes) throw new GraphContainerError('limit')
        const result = planGraphContainer(state.data, edit)
        const ids = edit.action === 'ungroup' ? [edit.id] : edit.ids
        if (!visible(state, ids)) throw new GraphContainerError('blocked')
        if (edit.action === 'move' && edit.parent !== null) {
          if (!visible(state, [edit.parent])) throw new GraphContainerError('blocked')
          if (state.collapsedIds.includes(edit.parent)) result.selectedIds = [edit.parent]
        }
        return result
      }
      const api: GraphContainers = {
        instance: editor.instance,
        editor,
        isCurrent: data => !ctx.signal.aborted && ctx.getSnapshot().data === data,
        canApply(edit) {
          try { plan(edit); return true } catch (error) {
            if (error instanceof GraphContainerError) return false
            throw error
          }
        },
        apply(edit, positions) {
          const { edits, selectedIds } = plan(edit)
          if (positions && editor.commit) return editor.commit({ positions }, edits, { selectedIds })
          return editor.apply(edits, { selectedIds })
        },
      }

      function command(id: string, en: string, zh: string,
        action: (state: GraphState, target?: GraphCommandTarget) => GraphContainerEdit | undefined,
        shortcut?: string, menu = false) {
        ctx.command({
          id: 'containers.' + id, label: { en, 'zh-CN': zh }, shortcut: shortcuts ? shortcut : undefined,
          menu: menu ? ['node'] : undefined, toolbar: !!shortcut,
          enabled(state, target) {
            const edit = action(state, target)
            return !!edit && api.canApply(edit)
          },
          run(state, target) {
            const edit = action(state, target)
            if (edit) api.apply(edit)
          },
        })
      }
      command('group', 'Group nodes', '创建容器', state => ({ action: 'group', ids: state.selectedIds }), 'Mod+G')
      command('ungroup', 'Ungroup', '解散容器', (state, target) => {
        const id = target?.kind === 'node' ? target.id : state.selectedIds.length === 1 ? state.selectedIds[0] : undefined
        return id === undefined ? undefined : { action: 'ungroup', id }
      }, 'Mod+Shift+G', true)
      command('moveHere', 'Move selection here', '移入此容器', (state, target) => target?.kind === 'node'
        ? { action: 'move', ids: state.selectedIds, parent: target.id } : undefined, undefined, true)
      command('lift', 'Move up one level', '移出当前容器', (state, target) =>
        ({ action: 'lift', ids: target?.kind === 'node' ? [target.id] : state.selectedIds }), undefined, true)
      if (history && !editor.commit) {
        ctx.command({ id: 'containers.undo', label: { en: 'Undo', 'zh-CN': '撤销' }, shortcut: shortcuts ? 'Mod+Z' : undefined,
          enabled: state => allowed(state) && editor.canUndo, run: () => editor.undo() })
        ctx.command({ id: 'containers.redo', label: { en: 'Redo', 'zh-CN': '重做' }, shortcut: shortcuts ? 'Mod+Shift+Z' : undefined,
          enabled: state => allowed(state) && editor.canRedo, run: () => editor.redo() })
      }
      return Object.freeze(api)
    },
  }
}
