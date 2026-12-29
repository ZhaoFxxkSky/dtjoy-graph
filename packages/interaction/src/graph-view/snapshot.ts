import { type StrataData, relationId } from '@dtjoy-graph/model'
import { foldWorkspace, type WorkspaceFilter } from '@dtjoy-graph/algorithm'
import { readWorkspaceCamera, type WorkspaceCamera } from './camera.js'

/** Camera position and target in 3D world coordinates. */
export interface GraphCamera3D {
  position: [number, number, number]
  target: [number, number, number]
}

/** Serializable navigation state. Does not contain the graph or its edits. */
export interface GraphViewSnapshot {
  kind: 'dtjoy-graph/view'
  version: 1
  mode: '2d' | '3d'
  filter: WorkspaceFilter | null
  selectedIds: string[]
  edgeId: string | null
  collapsedIds: string[] | null
  camera2d: WorkspaceCamera | null
  camera3d: GraphCamera3D | null
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new TypeError('Invalid graph view')
}

function object(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
  check(Object.keys(value).every(key => keys.includes(key)))
}

function strings(value: unknown): string[] {
  check(Array.isArray(value))
  const ids = [...value]
  check(ids.every(id => typeof id === 'string'))
  return ids
}

function point(value: unknown): [number, number, number] {
  check(Array.isArray(value) && value.length === 3 && [...value].every(Number.isFinite))
  return [value[0], value[1], value[2]]
}

const lists = ['layers', 'types', 'relationTypes', 'roots'] as const

// Copy in a fixed order so equivalent controlled filters compare equally, including Vue proxies.
export function readViewFilter(value: unknown): WorkspaceFilter | null {
  if (value === null) return null
  object(value, ['query', 'fuzzy', 'direction', 'maxHops', ...lists])
  const { query, fuzzy, direction, maxHops } = value
  const result: WorkspaceFilter = {}
  if (query !== undefined) {
    check(typeof query === 'string')
    result.query = query
  }
  if (fuzzy !== undefined) {
    check(typeof fuzzy === 'boolean')
    result.fuzzy = fuzzy
  }
  if (direction !== undefined) {
    check(direction === 'both' || direction === 'incoming' || direction === 'outgoing')
    result.direction = direction
  }
  if (maxHops !== undefined) {
    check(typeof maxHops === 'number' && Number.isSafeInteger(maxHops) && maxHops >= 0)
    result.maxHops = maxHops
  }
  for (const key of lists) if (value[key] !== undefined) result[key] = strings(value[key])
  return result
}

/** Validate and detach a JSON-compatible snapshot. Throws TypeError on invalid input. */
export function readGraphView(value: unknown): GraphViewSnapshot {
  object(value, ['kind', 'version', 'mode', 'filter', 'selectedIds', 'edgeId', 'collapsedIds', 'camera2d', 'camera3d'])
  const { kind, version, mode, edgeId, collapsedIds, camera2d, camera3d } = value
  check(kind === 'dtjoy-graph/view' && version === 1 && (mode === '2d' || mode === '3d'))
  check(edgeId === null || typeof edgeId === 'string')
  if (camera2d !== null) object(camera2d, ['x', 'y', 'zoom'])
  let spatial = null
  if (camera3d !== null) {
    object(camera3d, ['position', 'target'])
    const position = point(camera3d.position), target = point(camera3d.target)
    check(position.some((v, i) => v !== target[i]))
    spatial = { position, target }
  }
  return {
    kind, version, mode, filter: readViewFilter(value.filter),
    selectedIds: strings(value.selectedIds), edgeId,
    collapsedIds: collapsedIds === null ? null : strings(collapsedIds),
    camera2d: readWorkspaceCamera(camera2d), camera3d: spatial,
  }
}

/** Reconcile references against a new graph. An empty roots list still matches nothing. */
export function resolveGraphView(data: StrataData, value: unknown): GraphViewSnapshot {
  const view = readGraphView(value)
  const ids = new Set(data.nodes.map(node => node.id))
  const keep = (id: string) => ids.has(id)
  view.selectedIds = view.selectedIds.filter(keep)
  if (view.edgeId !== null && !data.relations.some(r => relationId(r) === view.edgeId)) view.edgeId = null
  if (view.filter?.roots) view.filter.roots = view.filter.roots.filter(keep)
  if (view.collapsedIds) view.collapsedIds = foldWorkspace(data, view.collapsedIds).collapsedIds
  return view
}
