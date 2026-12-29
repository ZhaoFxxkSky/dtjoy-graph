// 网格：平面摆法（LayoutMode 'grid'）。所有层的顶层节点铺进同一张盘面：按（组、度、id）排序成行×列，
// 同组的连成条带；间距按最大的节点直径取，摆不下时盘面半径按实际位置长（strata.ts 汇总时算）。
import type { ResolvedNode } from '../types.js'
import type { PlaneCtx } from './util.js'

export function layoutGrid(nodes: ResolvedNode[], _edges: [string, string][], ctx: PlaneCtx): void {
  const { groupIndex, deg } = ctx
  if (nodes.length === 0) return
  const gi = (n: ResolvedNode) => (n.group !== undefined ? (groupIndex.get(n.group) ?? groupIndex.size) : groupIndex.size)
  const order = [...nodes].sort((a, b) => gi(a) - gi(b) || deg(b.id) - deg(a.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let maxD = 0
  for (const n of nodes) maxD = Math.max(maxD, 2 * ctx.rWorld(n))
  const cell = maxD * 1.45
  const cols = Math.ceil(Math.sqrt(order.length))
  const rows = Math.ceil(order.length / cols)
  order.forEach((n, k) => {
    const col = k % cols
    const row = Math.floor(k / cols)
    ctx.out.set(n.id, { x: (col - (cols - 1) / 2) * cell, z: (row - (rows - 1) / 2) * cell })
  })
}
