import type { LayerSpec, NodeSpec, RelationSpec } from '@dtjoy-graph/model'
import type { GraphState } from '../graph-instance/index.js'
import type { GraphPluginContext } from '../plugins/types.js'

/** Additional records only. Relations may refer to nodes already in the graph. */
export interface GraphFragment {
  readonly layers?: readonly LayerSpec[]
  readonly nodes: readonly NodeSpec[]
  readonly relations: readonly RelationSpec[]
}

export interface GraphExpansionRequest {
  /** Aborts on cancellation, source replacement, branch removal or plugin disposal. */
  readonly signal: GraphPluginContext['signal']
  /** Immutable snapshot at request time. Responses merge into the current graph. */
  readonly state: GraphState
}

export interface GraphExpansionOptions {
  load(id: string, request: GraphExpansionRequest): GraphFragment | PromiseLike<GraphFragment>
  /** Pure predicate for leaf nodes or application permissions. Rechecked before merging. */
  canExpand?(id: string, state: GraphState): boolean
  /** Limits apply to the merged source. Defaults match GraphCanvas (60 nodes, 200 relations). */
  maxNodes?: number
  maxRelations?: number
  /** Hide the footer controls without removing node menus or palette actions. */
  toolbar?: boolean
}

export type GraphExpansionStatus = 'idle' | 'loading' | 'expanded' | 'error'

export interface GraphExpansion {
  readonly expandedIds: readonly string[]
  readonly loadingIds: readonly string[]
  status(id: string): GraphExpansionStatus
  error(id: string): unknown
  /** Concurrent calls for the same node share a promise. False if skipped or cancelled. */
  expand(id: string): Promise<boolean>
  /** Stop waiting immediately even when the loader ignores its signal. */
  cancel(id: string): boolean
  /** Release the branch and unreachable descendants. Also cancels a loading root. */
  collapse(id: string): boolean
  /** Release all branches and cancel outstanding requests. */
  collapseAll(): boolean
}
