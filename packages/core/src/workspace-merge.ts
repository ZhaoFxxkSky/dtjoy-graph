import { relationId, validate } from '@dtjoy-graph/model'
import type { RelationSpec } from './types.js'
import { readGraphWorkspace, type GraphWorkspace } from './workspace.js'

export interface WorkspaceMergeConflict {
  /** Opaque key for the choices map. Use this value rather than constructing a key from field names. */
  key: string
  /** Workspace or graph collection, or the name of a workspace setting. */
  section: string
  /** Original entity id, including generated relation ids. */
  id?: string
  /** Display path within the entity. Omitted for whole-entity choices. */
  field?: string
  /** An absent value is represented by undefined, distinct from JSON null. */
  base: unknown
  local: unknown
  remote: unknown
}

export interface WorkspaceMergeResult {
  /** Present only when every conflict is resolved and the resulting workspace is valid. */
  workspace?: GraphWorkspace
  /** All conflicts, including those already resolved by a choice. */
  conflicts: WorkspaceMergeConflict[]
  /** Validation error for a completed merge, for example a dangling relation. */
  invalid?: string
}

type Row = Record<string, unknown>
type Values = [unknown, unknown, unknown]

// Inputs and output pass through the public decoder. This detaches mutable values,
// strips unsupported view fields and normalizes position locks.
function snapshot(input: unknown): GraphWorkspace {
  const { data, view } = readGraphWorkspace(input)
  const entries = <T extends object>(map: Map<string, T>) => Array.from(map, ([id, value]) => ({ id, ...value }))
  return {
    schema: 'dtjoy-graph/workspace-v1', data,
    positions: entries(view.positions), nodeStyles: entries(view.nodeStyles),
    ...(view.edgeStyles && { edgeStyles: entries(view.edgeStyles) }),
    ...(view.frames && { frames: entries(view.frames) }),
    ...(view.lockedIds && { lockedIds: view.lockedIds }),
    ...(view.theme && { theme: view.theme }),
    ...(view.routing && { routing: view.routing }),
    ...(view.canvas && { canvas: view.canvas }),
  }
}

// Object key order does not matter. Array order does, including frame membership lists.
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true
  const stack = [a, b]
  while (stack.length) {
    const right = stack.pop(), left = stack.pop()
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) !== Array.isArray(right)) return false
    const keys = Object.keys(left)
    if (keys.length !== Object.keys(right).length) return false
    for (const key of keys) {
      if (!Object.hasOwn(right, key)) return false
      const x = (left as Row)[key], y = (right as Row)[key]
      if (x !== y) stack.push(x, y)
    }
  }
  return true
}

const own = (value: unknown, key: string) => value && Object.hasOwn(value, key) ? (value as Row)[key] : undefined
const collections = new Set(['layers', 'nodes', 'relations', 'groupings'])

// If no fields remain, merge presence separately to distinguish {} or [] from omission.
function present(values: Values) {
  const [base, local, remote] = values.map(value => value !== undefined)
  return base === local ? remote : local
}

/**
 * Three-way merge of workspace-v1 snapshots. All inputs are validated before merging.
 * Re-run with the same three snapshots and a local or remote choice for each conflict key.
 */
export function mergeGraphWorkspaces(
  base: GraphWorkspace, local: GraphWorkspace, remote: GraphWorkspace,
  choices?: ReadonlyMap<string, 'local' | 'remote'>,
): WorkspaceMergeResult {
  const files = [snapshot(base), snapshot(local), snapshot(remote)] as const
  const [baseLocks, localLocks, remoteLocks] = files.map(file => new Set(file.lockedIds))
  const lockedIds: string[] = []
  const conflicts: WorkspaceMergeConflict[] = []
  let pending = false

  function pick(section: string, id: string | undefined, path: string[], [base, local, remote]: Values, independent = false) {
    if (!independent) {
      if (equal(local, remote) || equal(base, remote)) return local
      if (equal(base, local)) return remote
    }
    const key = JSON.stringify([section, id ?? null, ...path])
    conflicts.push({ key, section, ...(id !== undefined && { id }), ...(path.length && { field: path.join('.') }), base, local, remote })
    const choice = choices?.get(key)
    if (choice === 'remote') return remote
    if (choice !== 'local') pending = true
    return local
  }

  function fields(section: string, id: string | undefined, path: string[], rows: Values): Row {
    const keys = new Set(rows.flatMap(row => Object.keys(row ?? {})))
    const out: [string, unknown][] = []
    for (const key of keys) {
      const values = rows.map(row => own(row, key)) as Values
      const next = [...path, key]
      let value: unknown
      if (section === 'data' && collections.has(key)) value = table(key, values)
      else if (section === 'groupings' && !path.length && key === 'groups') value = table(section, values, id)
      else if (!path.length && (key === 'attrs' || (section === 'nodes' && key === 'groups')) &&
               (section === 'nodes' || section === 'relations') && values[1] && values[2]) {
        value = fields(section, id, next, values)
      } else value = pick(section, id, next, values)
      if (value !== undefined) out.push([key, value])
    }
    // Also safe for user-defined attribute keys such as "__proto__".
    return Object.fromEntries(out)
  }

  function table(section: string, lists: Values, grouping?: string): Row[] | undefined {
    const maps = lists.map(list => {
      const map = new Map<string, Row>()
      for (const row of (list ?? []) as Row[]) {
        const key = section === 'relations' ? relationId(row as unknown as RelationSpec) : row.id as string
        map.set(key, row)
      }
      return map
    })
    const [original, ours, theirs] = maps
    const ids = new Set(maps.flatMap(map => [...map.keys()]))
    const merged = new Map<string, Row>()
    const style = section === 'nodeStyles' || section === 'edgeStyles'
    for (const key of ids) {
      const values: Values = [original.get(key), ours.get(key), theirs.get(key)]
      const [before, a, b] = values
      const id = grouping ?? key, path = grouping === undefined ? [] : ['groups', key]
      // A new style is a set of overrides on an existing entity. Two new graph
      // entities with the same id, however, can represent unrelated creations.
      const added = !before && !!a && !!b && !style && section !== 'positions'
      // A deletion against a lock change is a node conflict even if the row itself
      // did not change. A single choice decides both existence and the lock.
      const lockEdit = section === 'nodes' && !!before && !!a !== !!b &&
        (a ? localLocks : remoteLocks).has(key) !== baseLocks.has(key)
      const result = !a || !b || added || section === 'positions'
        ? pick(section, id, path, values, added || lockEdit) as Row | undefined
        : fields(section, id, path, values)
      if (result === undefined) continue
      merged.set(key, result)
      if (section === 'nodes') {
        // Whole-node choices take the winning branch's lock. For shared nodes
        // membership is a boolean, so either side can toggle it independently.
        const left = localLocks.has(key), right = remoteLocks.has(key)
        const locked = a && b && before ? (baseLocks.has(key) === left ? right : left)
          : result === a ? left : right
        if (locked) lockedIds.push(key)
      }
    }
    if (!merged.size) return present(lists) ? [] : undefined

    // Resolve reordering independently of edits. Keep additions next to their
    // preceding shared id, local additions first when the insertion slot is shared.
    const common = new Set([...original.keys()].filter(key => ours.has(key) && theirs.has(key)))
    const orders = maps.map(map => [...map.keys()].filter(key => common.has(key))) as Values
    const order = pick(section, grouping, [grouping === undefined ? 'order' : 'groups'], orders) as string[]
    const after = new Map<string | undefined, string[]>()
    const placed = new Set(common)
    for (const map of [ours, theirs]) {
      let anchor: string | undefined
      for (const key of map.keys()) {
        if (common.has(key)) anchor = key
        else if (!placed.has(key) && merged.has(key)) {
          const bucket = after.get(anchor) ?? []
          bucket.push(key)
          after.set(anchor, bucket)
          placed.add(key)
        }
      }
    }
    return [...(after.get(undefined) ?? []), ...order.flatMap(key => [key, ...(after.get(key) ?? [])])].map(key => merged.get(key)!)
  }

  const candidate: Row = {
    schema: files[0].schema,
    data: fields('data', undefined, [], files.map(file => file.data) as Values),
  }
  if (lockedIds.length) candidate.lockedIds = lockedIds
  for (const key of ['positions', 'nodeStyles', 'edgeStyles', 'frames', 'theme', 'routing'] as const) {
    const values = files.map(file => file[key]) as Values
    const result = key === 'theme' || key === 'routing' ? pick(key, undefined, [], values) : table(key, values)
    if (result !== undefined) candidate[key] = result
  }
  const settings = files.map(file => file.canvas) as Values
  const canvas = fields('canvas', undefined, [], settings)
  if (Object.keys(canvas).length || present(settings)) candidate.canvas = canvas
  if (pending) return { conflicts }
  try {
    const workspace = snapshot(candidate)
    const issue = validate(workspace.data).find(i => i.code === 'unknown-group' || i.code === 'unknown-grouping')
    if (issue) return { conflicts, invalid: issue.message }
    for (const dim of workspace.data.groupings ?? []) {
      const parents = new Map(dim.groups.map(g => [g.id, g.parent]))
      const visited = new Map<string, string>()
      for (const start of parents.keys()) {
        if (visited.has(start)) continue
        let id: string | undefined = start
        while (id !== undefined && !visited.has(id)) {
          if (!parents.has(id)) return { conflicts, invalid: 'Unknown parent group: ' + id }
          visited.set(id, start)
          id = parents.get(id)
        }
        if (id !== undefined && visited.get(id) === start) return { conflicts, invalid: 'Group parent cycle: ' + id }
      }
    }
    return { conflicts, workspace }
  } catch (error) {
    return { conflicts, invalid: error instanceof Error ? error.message : String(error) }
  }
}
