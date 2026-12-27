// 有向层次布局：源点 → 下游。先用确定性 DFS 找出回边，再按最长路径分层，最后做少量重心排序减少交叉。
import type { HierarchyInfo, HierarchyOptions, ResolvedNode } from '../types.js'
import type { PlaneCtx } from './util.js'

const idCmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

interface DirectedEdge {
  id: string
  source: string
  target: string
}

/** 返回循环中反向的关系 id；方向只用于布局，原始关系渲染不变。 */
export function layoutHierarchy(nodes: ResolvedNode[], edges: [string, string][], ctx: PlaneCtx, options: HierarchyOptions = {}): HierarchyInfo {
  const ids = new Set(nodes.map((n) => n.id))
  const outgoing = new Map<string, DirectedEdge[]>()
  const incoming = new Map<string, DirectedEdge[]>()
  const seen = new Set<string>()
  const reversed = new Set<string>()
  const all: DirectedEdge[] = []
  for (const [source, target] of edges) {
    const id = `${source}|${target}`
    if (!ids.has(source) || !ids.has(target) || seen.has(id)) continue
    seen.add(id)
    // 关系 id 在布局内部是 source|target；外部 JSON 仍保留原始关系 id 的映射，见 strata.ts
    const edge = { id, source, target }
    if (source === target) {
      reversed.add(id)
      continue
    }
    all.push(edge)
    const out = outgoing.get(source)
    if (out) out.push(edge)
    else outgoing.set(source, [edge])
    const inc = incoming.get(target)
    if (inc) inc.push(edge)
    else incoming.set(target, [edge])
  }
  for (const list of outgoing.values()) list.sort((a, b) => idCmp(a.target, b.target))

  // DFS：灰色节点就是回边。显式栈避免深链递归。
  const state = new Map<string, 0 | 1 | 2>()
  const roots = [...nodes].sort((a, b) => ctx.deg(b.id) - ctx.deg(a.id) || idCmp(a.id, b.id))
  for (const root of roots) {
    if (state.has(root.id)) continue
    state.set(root.id, 1)
    const stack: { id: string; next: number }[] = [{ id: root.id, next: 0 }]
    while (stack.length > 0) {
      const top = stack[stack.length - 1]
      const next = outgoing.get(top.id)?.[top.next]
      if (!next) {
        state.set(top.id, 2)
        stack.pop()
        continue
      }
      top.next++
      if (state.get(next.target) === 1) {
        reversed.add(next.id)
        continue
      }
      if (state.get(next.target) === 2) continue
      state.set(next.target, 1)
      stack.push({ id: next.target, next: 0 })
    }
  }

  // Kahn 最长路径分层：只使用未反向的关系，保证每个节点都得到有限层级。
  const rank = new Map<string, number>(nodes.map((n) => [n.id, 0]))
  const indegree = new Map<string, number>(nodes.map((n) => [n.id, 0]))
  const forward = new Map<string, DirectedEdge[]>()
  for (const edge of all) {
    if (reversed.has(edge.id)) continue
    const list = forward.get(edge.source)
    if (list) list.push(edge)
    else forward.set(edge.source, [edge])
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1)
  }
  const compare = (a: string, b: string) => ctx.deg(b) - ctx.deg(a) || idCmp(a, b)
  const queue = nodes.filter((n) => (indegree.get(n.id) ?? 0) === 0).map((n) => n.id).sort(compare)
  while (queue.length > 0) {
    const current = queue.shift()!
    const nextRank = (rank.get(current) ?? 0) + 1
    for (const edge of forward.get(current) ?? []) {
      rank.set(edge.target, Math.max(rank.get(edge.target) ?? 0, nextRank))
      const left = (indegree.get(edge.target) ?? 0) - 1
      indegree.set(edge.target, left)
      if (left === 0) {
        queue.push(edge.target)
        queue.sort(compare)
      }
    }
  }

  const levels: string[][] = []
  for (const n of nodes) {
    const r = rank.get(n.id) ?? 0
    const list = levels[r] ?? (levels[r] = [])
    list.push(n.id)
  }
  for (const list of levels) list.sort(compare)
  const position = new Map<string, number>()
  for (const list of levels) list.forEach((id, i) => position.set(id, i))

  // 下扫看前一层、上扫看后一层；固定轮数，保持确定性和可预测成本。
  for (let pass = 0; pass < 4; pass++) {
    const down = pass % 2 === 0
    for (let r = down ? 1 : levels.length - 2; down ? r < levels.length : r >= 0; r += down ? 1 : -1) {
      const list = levels[r]
      if (!list) continue
      const neighborRank = down ? r - 1 : r + 1
      const score = new Map<string, number>()
      for (const id of list) {
        const neighbors = [...(incoming.get(id) ?? []), ...(outgoing.get(id) ?? [])].filter((e) => (rank.get(e.source === id ? e.target : e.source) ?? -1) === neighborRank)
        if (neighbors.length === 0) continue
        let sum = 0
        for (const edge of neighbors) sum += position.get(edge.source === id ? edge.target : edge.source) ?? 0
        score.set(id, sum / neighbors.length)
      }
      list.sort((a, b) => (score.get(a) ?? position.get(a) ?? 0) - (score.get(b) ?? position.get(b) ?? 0) || compare(a, b))
      list.forEach((id, i) => position.set(id, i))
    }
  }

  let maxD = 0
  for (const n of nodes) maxD = Math.max(maxD, 2 * ctx.rWorld(n))
  const levelGap = maxD * 2.4
  const siblingGap = maxD * 1.6
  const depthMid = ((levels.length - 1) * levelGap) / 2
  const orientation = options.orientation ?? 'left-right'
  const horizontal = orientation === 'left-right' || orientation === 'right-left'
  const forwardDirection = orientation === 'left-right' || orientation === 'top-bottom' ? 1 : -1
  for (let r = 0; r < levels.length; r++) {
    const list = levels[r]
    for (let i = 0; i < list.length; i++) {
      const main = forwardDirection * (r * levelGap - depthMid)
      const cross = (i - (list.length - 1) / 2) * siblingGap
      ctx.out.set(list[i], horizontal ? { x: main, z: cross } : { x: cross, z: main })
    }
  }
  // strata.ts 将 source|target 转回真实关系 id；这里先给出方向元数据。
  return { reversed: [...reversed].sort(idCmp) }
}
