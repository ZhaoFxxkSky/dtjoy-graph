// 同心圆：平面摆法（LayoutMode 'concentric'）。所有层的顶层节点铺进同一张盘面：度最大的节点在盘心，
// 其余按度由内向外分环（容量按周长，装不下就往外推）。
// 环内角度先按（组、度、id），再按内环邻居的角度重心迭代几轮——同组、相连的节点在角度上聚拢，
// 跨环的长边和交叉大幅减少。环距和弧向间距都按最大的节点直径取。
import type { ResolvedNode } from '../types.js'
import { TAU, type PlaneCtx } from './util.js'

const idCmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

export function layoutConcentric(nodes: ResolvedNode[], edges: [string, string][], ctx: PlaneCtx): void {
  const { groupIndex, deg } = ctx
  if (nodes.length === 0) return
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const gi = (id: string) => {
    const n = byId.get(id)!
    return n.group !== undefined ? (groupIndex.get(n.group) ?? groupIndex.size) : groupIndex.size
  }
  // 邻接（排角度用）：层内边、跨层映射都算；重边、自环不算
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

  const order = [...nodes].sort((a, b) => deg(b.id) - deg(a.id) || gi(a.id) - gi(b.id) || idCmp(a.id, b.id))
  let maxD = 0
  for (const n of nodes) maxD = Math.max(maxD, 2 * ctx.rWorld(n))
  const gap = maxD * 1.5
  const spacing = maxD * 1.3

  // 分环：度最大的在盘心，其余按度填环，容量按周长
  const ringOf = new Map<string, number>()
  const rings: string[][] = [[order[0].id]]
  ringOf.set(order[0].id, 0)
  for (let i = 1, k = 1; i < order.length; k++) {
    const cap = Math.max(6, Math.floor((TAU * k * gap) / spacing))
    const ring = order.slice(i, i + cap).map((n) => n.id)
    rings.push(ring)
    for (const id of ring) ringOf.set(id, k)
    i += ring.length
  }

  // 环内角度：均匀分布；排序先按（组、度、id），再按内环邻居的角度重心迭代
  const angle = new Map<string, number>()
  const placeRing = (k: number) => {
    const ring = rings[k]
    const off = (k % 2) * 0.5
    ring.forEach((id, j) => angle.set(id, ((j + off) / ring.length) * TAU - Math.PI / 2))
  }
  /** 内环邻居方向的向量和；没有（或相互抵消）是 null */
  const bary = (id: string, k: number): number | null => {
    let sx = 0
    let sz = 0
    for (const o of nbrs.get(id) ?? []) {
      if ((ringOf.get(o) ?? k) >= k) continue
      const a = angle.get(o)
      if (a === undefined) continue
      sx += Math.cos(a)
      sz += Math.sin(a)
    }
    return Math.hypot(sx, sz) < 1e-6 ? null : Math.atan2(sz, sx)
  }
  const byBary = (k: number) => (a: string, b: string) => {
    const ba = bary(a, k)
    const bb = bary(b, k)
    return (ba === null ? 1 : bb === null ? -1 : 0) || (ba !== null && bb !== null ? ba - bb : 0) || gi(a) - gi(b) || deg(b) - deg(a) || idCmp(a, b)
  }
  const byGroup = (a: string, b: string) => gi(a) - gi(b) || deg(b) - deg(a) || idCmp(a, b)
  if (rings.length > 1) {
    rings[1].sort(byGroup)
    placeRing(1)
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 2; k < rings.length; k++) {
      rings[k].sort(byBary(k))
      placeRing(k)
    }
  }

  ctx.out.set(order[0].id, { x: 0, z: 0 })
  for (let k = 1; k < rings.length; k++) {
    for (const id of rings[k]) {
      const a = angle.get(id)!
      ctx.out.set(id, { x: Math.cos(a) * k * gap, z: Math.sin(a) * k * gap })
    }
  }
}
