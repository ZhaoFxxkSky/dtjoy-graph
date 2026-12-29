import type { GraphInstance, GraphNavigation, GraphState } from '@dtjoy-graph/interaction'
import { supportsGraph, type GraphEvents, type GraphMode, type GraphPluginHost, type GraphRequest } from './types.js'
import type { StrataData } from '../../types.js'
import type { WorkspaceFilter } from '@dtjoy-graph/algorithm'
import type { WorkspaceContainerDrop } from '../workspace-container.js'
import type { WorkspaceEditor } from '../../workspace-editor/index.js'

interface Inputs {
  data?: StrataData
  instance?: GraphInstance
  plugins?: GraphPluginHost
  containerDrop?: WorkspaceContainerDrop
  workspaceEditor?: WorkspaceEditor
  selectedIds?: readonly string[]
  selectedId?: string
  edgeId?: string
  mode?: GraphMode
  filter?: WorkspaceFilter | null
  collapsedIds?: readonly string[]
}
export type GraphLocalState = Partial<GraphNavigation>

/** A controlled field overrides the shared instance. A plain data canvas keeps local state. */
export function bindGraphState(
  props: Inputs, snapshot: GraphState | undefined, local: GraphLocalState,
  setLocal: (patch: GraphLocalState) => void, notify: (request: GraphRequest) => void,
  onCollapse?: (ids: string[]) => void,
) {
  const { instance, selectedId, selectedIds, edgeId, collapsedIds, mode, filter } = props
  if (instance && props.data !== undefined) throw new TypeError('GraphCanvas accepts either data or instance')
  if ((props.plugins && props.plugins.instance !== instance) ||
      (props.workspaceEditor && props.workspaceEditor.instance !== instance) ||
      (props.containerDrop && props.containerDrop.containers.instance !== instance)) {
    throw new TypeError('GraphCanvas plugins require the same graph instance')
  }
  if (props.workspaceEditor && props.containerDrop && props.containerDrop.containers.editor !== props.workspaceEditor) {
    throw new TypeError('Container drop requires the same workspace editor')
  }
  const source = snapshot?.data ?? props.data
  if (!source) throw new TypeError('GraphCanvas requires data or instance')
  const state = snapshot ?? local
  const controlled = selectedIds !== undefined || selectedId !== undefined || edgeId !== undefined
  const supported = supportsGraph(source)
  const canFold = !!onCollapse || (!!instance && collapsedIds === undefined)
  function request(change: GraphRequest) {
    if (change.collapsedIds !== undefined && !canFold) return false
    const patch: GraphRequest = {}
    if (mode === undefined && change.mode !== undefined) patch.mode = change.mode
    if (filter === undefined && change.filter !== undefined) patch.filter = change.filter
    if (instance && collapsedIds === undefined && change.collapsedIds) patch.collapsedIds = change.collapsedIds
    if (!controlled && (change.selectedIds || change.edgeId !== undefined)) {
      patch.selectedIds = change.selectedIds ?? []
      patch.edgeId = change.edgeId ?? null
    }
    if (Object.keys(patch).length) {
      if (instance) instance.update(patch,'canvas')
      else setLocal(patch)
    }
    if (change.collapsedIds) onCollapse?.(change.collapsedIds)
    notify(change)
    return true
  }
  return {
    source, supported, request,
    mode: mode ?? state.mode ?? '2d',
    filter: supported ? (filter === undefined ? state.filter ?? null : filter) : null,
    selectedIds: controlled ? selectedIds ?? (selectedId === undefined ? [] : [selectedId]) : state.selectedIds ?? [],
    edgeId: controlled ? edgeId : state.edgeId ?? undefined,
    collapsedIds: collapsedIds ?? state.collapsedIds,
    onCollapse: canFold ? (ids: string[]) => { request({collapsedIds:ids}) } : undefined,
  }
}

/** Translate controller calls into a single request per gesture, including search and restore. */
export function graphRequests(
  commit: (change: GraphRequest) => boolean, onSingle?: (id: string) => void,
): Pick<GraphEvents,'choose'|'select'|'selection'|'reveal'|'request'> {
  function request(change: GraphRequest) {
    if (!commit(change)) return false
    if (change.selectedIds?.length === 1) onSingle?.(change.selectedIds[0])
    return true
  }
  return {
    request,
    choose: mode => request({mode}),
    select: id => request({selectedIds:[id]}),
    selection: (ids,edgeId) => request(edgeId === null ? {selectedIds:ids} : {edgeId}),
    reveal: collapsedIds => request({collapsedIds}),
  }
}
