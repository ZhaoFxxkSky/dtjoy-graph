// 树布局：径向同心树，以及 LR / RL / TB / BT 轴向树。
// 两种形态共用同一份确定性 BFS 森林：根取未访问节点里度最大的，邻居按度和 id 排；全用迭代，深链不爆栈。
import type { ResolvedNode, TreeLayoutOptions, TreeOrientation } from '../types.js'
import { layoutConcentric } from './concentric.js'
import { TAU, type PlaneCtx } from './util.js'

const idCmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

interface Tree {
  root: string
  /** 按深度分层的节点（下标 = 深度，0 是根） */
  levels: string[][]
  children: Map<string, string[]>
  parent: Map<string, string>
  /** 张角 ∝ 最宽一层的节点数 */
  width: number
  a0: number
  span: number
}

interface TreeModel {
  forest: Tree[]
  lone: ResolvedNode[]
  maxDepth: number
  maxD: number
  gap: number
  spacing: number
}

function buildTreeModel(nodes: ResolvedNode[], edges: [string, string][], ctx: PlaneCtx): TreeModel {
  const { deg } = ctx
  const byId = new Map(nodes.map((n) => [n.id, n]))
  // 邻接：只算画出来的节点之间的边，重边、自环不算
  const nbrs = new Map<string, string[]>()
  const seen = new Set<string>()
  for (const [a, b] of edges) {
    if (a === b || !byId.has(a) || !byId.has(b)) continue
    const key = a < b ? `${a}|${b}` : `${b}|${a}`
    if (seen.has(key)) continue
    seen.add(key)
    const pa = nbrs.get(a)
    if (pa) pa.push(b)
    else nbrs.set(a, [b])
    const pb = nbrs.get(b)
    if (pb) pb.push(a)
    else nbrs.set(b, [a])
  }
  const lone = nodes.filter((n) => !nbrs.has(n.id)).sort((a, b) => idCmp(a.id, b.id))
  let maxD = 0
  for (const n of nodes) maxD = Math.max(maxD, 2 * ctx.rWorld(n))
  const gap = maxD * 1.6
  const spacing = maxD * 1.3

  const visited = new Set<string>()
  const forest: Tree[] = []
  let maxDepth = 0
  for (const r of [...nodes].filter((n) => nbrs.has(n.id)).sort((a, b) => deg(b.id) - deg(a.id) || idCmp(a.id, b.id))) {
    if (visited.has(r.id)) continue
    const children = new Map<string, string[]>()
    const parent = new Map<string, string>()
    const levels: string[][] = [[r.id]]
    const depth = new Map<string, number>([[r.id, 0]])
    visited.add(r.id)
    let front = [r.id]
    while (front.length > 0) {
      const next: string[] = []
      for (const cur of front) {
        const d = depth.get(cur)!
        for (const nx of [...(nbrs.get(cur) ?? [])].sort((a, b) => deg(b) - deg(a) || idCmp(a, b))) {
          if (visited.has(nx)) continue
          visited.add(nx)
          depth.set(nx, d + 1)
          parent.set(nx, cur)
          maxDepth = Math.max(maxDepth, d + 1)
          const list = children.get(cur)
          if (list) list.push(nx)
          else children.set(cur, [nx])
          next.push(nx)
        }
      }
      if (next.length > 0) levels.push(next)
      front = next
    }
    forest.push({ root: r.id, levels, children, parent, width: Math.max(...levels.map((l) => l.length)), a0: 0, span: 0 })
  }
  return { forest, lone, maxDepth, maxD, gap, spacing }
}

/** 径向同心树：保留原有算法和坐标，旧 mode:'tree' 的行为不变。 */
function layoutRadialTree(model: TreeModel, ctx: PlaneCtx): void {
  const { forest, lone, maxDepth, gap, spacing } = model
  const totalW = forest.reduce((s, t) => s + t.width, 0) || 1
  let a0 = -Math.PI / 2
  for (const t of forest) {
    t.a0 = a0
    t.span = (TAU * t.width) / totalW
    a0 += t.span
  }

  // 一棵树的根在盘心；几棵树的根在第一环
  const base = forest.length > 1 ? 1 : 0
  const rings = maxDepth + base
  const radii: number[] = [0]
  for (let k = 1; k <= rings; k++) {
    let need = radii[k - 1] + gap
    if (base === 1 && k === 1) need = Math.max(need, (forest.length * spacing) / TAU)
    for (const t of forest) {
      const count = base === 1 && k === 1 ? 1 : (t.levels[k - base]?.length ?? 0)
      if (count > 0) need = Math.max(need, (count * spacing) / t.span)
    }
    radii.push(need)
  }

  const angleOf = new Map<string, number>()
  forest.forEach((t, i) => {
    const rootA = base === 0 ? t.a0 + t.span / 2 : ((i + 0.5) / forest.length) * TAU - Math.PI / 2
    angleOf.set(t.root, rootA)
    if (base === 0) ctx.out.set(t.root, { x: 0, z: 0 })
    else ctx.out.set(t.root, { x: Math.cos(rootA) * radii[1], z: Math.sin(rootA) * radii[1] })
    for (let d = 1; d < t.levels.length; d++) {
      const level = [...t.levels[d]].sort((a, b) => {
        const pa = angleOf.get(t.parent.get(a)!)!
        const pb = angleOf.get(t.parent.get(b)!)!
        return pa - pb || ctx.deg(b) - ctx.deg(a) || idCmp(a, b)
      })
      const rr = radii[d + base]
      level.forEach((id, j) => {
        const a = t.a0 + ((j + 0.5) / level.length) * t.span
        angleOf.set(id, a)
        ctx.out.set(id, { x: Math.cos(a) * rr, z: Math.sin(a) * rr })
      })
    }
  })

  if (lone.length > 0) {
    const rr = Math.max(radii[rings] + gap, (lone.length * spacing) / TAU)
    lone.forEach((n, k) => {
      const a = (k / lone.length) * TAU - Math.PI / 2
      ctx.out.set(n.id, { x: Math.cos(a) * rr, z: Math.sin(a) * rr })
    })
  }
}

/** 轴向树：叶子按确定性顺序排开，父节点在子节点的中间；深度决定主轴，兄弟决定交叉轴。 */
function layoutAxesTree(model: TreeModel, ctx: PlaneCtx, orientation: Exclude<TreeOrientation, 'radial'>): void {
  const { forest, lone, maxDepth, maxD, spacing } = model
  const cross = new Map<string, number>()
  const depth = new Map<string, number>()
  let cursor = 0
  forest.forEach((t, ti) => {
    if (ti > 0) cursor += spacing // 多棵树之间再留一档
    for (let d = t.levels.length - 1; d >= 0; d--) {
      for (const id of t.levels[d]) {
        depth.set(id, d)
        const children = t.children.get(id) ?? []
        if (children.length === 0) {
          cross.set(id, cursor)
          cursor += spacing
        } else {
          const first = cross.get(children[0])!
          const last = cross.get(children[children.length - 1])!
          cross.set(id, (first + last) / 2)
        }
      }
    }
  })
  // 孤立节点不参与 BFS：在轴向布局里排成独立的一行/列，不再套用最外圈规则
  for (const n of lone) {
    depth.set(n.id, 0)
    cross.set(n.id, cursor)
    cursor += spacing
  }
  const crossMid = Math.max(0, cursor - spacing) / 2
  const levelGap = maxD * 2.2
  const depthMid = (maxDepth * levelGap) / 2
  const horizontal = orientation === 'left-right' || orientation === 'right-left'
  const forward = orientation === 'left-right' || orientation === 'top-bottom' ? 1 : -1
  for (const [id, c] of cross) {
    const main = forward * ((depth.get(id) ?? 0) * levelGap - depthMid)
    const across = c - crossMid
    ctx.out.set(id, horizontal ? { x: main, z: across } : { x: across, z: main })
  }
}

export function layoutTree(nodes: ResolvedNode[], edges: [string, string][], ctx: PlaneCtx, options: TreeLayoutOptions = {}): void {
  if (nodes.length === 0) return
  const model = buildTreeModel(nodes, edges, ctx)
  const orientation = options.orientation ?? 'radial'
  // 原径向算法在无边时退化为同心圆；轴向布局则把无边节点排成一行或一列
  if (orientation === 'radial' && model.lone.length === nodes.length) {
    layoutConcentric(nodes, edges, ctx)
    return
  }
  if (orientation === 'radial') layoutRadialTree(model, ctx)
  else layoutAxesTree(model, ctx, orientation)
}
