import type { GraphEdit } from '@dtjoy-graph/editor'
import type { LocalizedText, StrataData } from './types.js'
import type { WorkspacePosition, WorkspaceView } from './workspace.js'
import { relationId } from '@dtjoy-graph/model'
import { readWaypoints } from './workspace-fields.js'

export interface WorkspaceCopy {
  /** New node IDs in selection order. */
  ids: string[]
  /** Apply this batch in one call to the graph editor, then adopt view on success. */
  edits: GraphEdit[]
  /** New view, sharing untouched records with the input. */
  view: WorkspaceView
}

function reserve(base: string, used: Set<string>) {
  let i = 1, key = base + '-copy'
  while (used.has(key)) key = base + '-copy-' + (++i)
  used.add(key)
  return key
}

function caption(label: LocalizedText, suffix: string): LocalizedText {
  if (typeof label === 'string') return label + suffix
  return Object.fromEntries(Object.entries(label).map(([key,value]) => [key, value ? value + suffix : value]))
}

// Find a nearby open slot for the entire selection. Use a common translation,
// so relative positions are preserved even for non-rectangular arrangements.
function translation(positions: Map<string,WorkspacePosition>, ids: string[]) {
  const source = ids.flatMap(id=>positions.has(id)?[positions.get(id)!]:[])
  if (!source.length) return {x:0,y:0}
  let right = -Infinity, left = Infinity
  for (const p of source) left = Math.min(left,p.x)
  for (const point of positions.values()) right = Math.max(right, point.x)
  const free = (x:number,y:number) => {
    for (const p of source) {
      for (const q of positions.values()) {
        if (Math.abs(p.x+x-q.x)<166 && Math.abs(p.y+y-q.y)<90) return false
      }
    }
    return true
  }
  if (source.length * positions.size > 100_000) return {x:right+232-left,y:0}
  for (let radius=1; radius<=3; radius++) {
    for (const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
      const x=dx*radius*232, y=dy*radius*120
      if (free(x,y)) return {x,y}
    }
  }
  return {x:right+232-left,y:0}
}

/**
 * Prepare a copy of selected nodes and all internal relations without modifying
 * the input graph. Only complete frames are duplicated. External parents are
 * detached. New nodes start unlocked. Pass the visible positions for a placed
 * copy. Use on local selections.
 */
export function copyWorkspaceSelection(data:StrataData, view:WorkspaceView, ids:readonly string[], suffix=' copy'): WorkspaceCopy {
  const order = [...new Set(ids)]
  if (!order.length) throw new RangeError('Select at least one workspace node')
  const nodes = new Map(data.nodes.map(n=>[n.id,n]))
  const used = new Set(nodes.keys())
  const remap = new Map(order.map(id=>{
    if (!nodes.has(id)) throw new RangeError('Unknown workspace node: '+id)
    return [id,reserve(id,used)]
  }))
  const positions = new Map(view.positions), nodeStyles = new Map(view.nodeStyles)
  const offset = translation(positions,order)
  const edits:GraphEdit[] = []
  const next:WorkspaceView = {...view,positions,nodeStyles}
  if (view.lockedIds) next.lockedIds = [...view.lockedIds]
  for (const [old,id] of remap) {
    const original = nodes.get(old)!
    const node = {...original,id,label:caption(original.label ?? old,suffix)}
    if (original.parent !== undefined && remap.has(original.parent)) node.parent = remap.get(original.parent)
    else delete node.parent
    edits.push({type:'addNode',node:structuredClone(node)})
    const position = positions.get(old)
    if (position) {
      const x = position.x+offset.x, y = position.y+offset.y
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Workspace copy exceeds coordinate range')
      positions.set(id,{x,y})
    }
    const style = nodeStyles.get(old)
    if (style) nodeStyles.set(id,{...style})
  }
  const edges = new Set(data.relations.map(relationId))
  for (const r of data.relations) {
    const source = remap.get(r.source), target = remap.get(r.target)
    if (source===undefined || target===undefined) continue
    const key = relationId(r), id = reserve(key,edges)
    edits.push({type:'addRelation',relation:structuredClone({...r,id,source,target})})
    const style = view.edgeStyles?.get(key)
    if (style) {
      if (next.edgeStyles===view.edgeStyles) next.edgeStyles = new Map(view.edgeStyles)
      const copy = { ...style }
      if (style.waypoints) copy.waypoints = readWaypoints(style.waypoints.map(p => ({ x:p.x+offset.x, y:p.y+offset.y })))
      next.edgeStyles!.set(id,copy)
    }
  }
  if (view.frames) {
    const frames = new Set(view.frames.keys())
    for (const [key,frame] of view.frames) {
      if (!frame.members.every(id=>remap.has(id))) continue
      if (next.frames===view.frames) next.frames=new Map(view.frames)
      next.frames!.set(reserve(key,frames),{...frame,title:frame.title+suffix,members:frame.members.map(id=>remap.get(id)!)})
    }
  }
  return {ids:[...remap.values()],edits,view:next}
}
