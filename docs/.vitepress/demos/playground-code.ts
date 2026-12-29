import type { StrataData, WorkspaceDirection, WorkspaceLayout, WorkspaceEdgeStyle, WorkspaceFrame, WorkspaceNodeStyle, WorkspaceRouting } from 'dtjoy-graph/headless'

export type ConnectionMode = 'free' | 'simple' | 'dag'

export function connectionRulesFor(mode: ConnectionMode = 'simple') {
  return {
    locale: 'zh-CN' as const, allowParallel: mode === 'free', allowSelf: mode === 'free',
    acyclic: mode === 'dag', maxRelations: 200,
  }
}

export type PlayOptions = {
  /** The host chooses this constraint. Graph files and drafts cannot replace it. */
  connectionMode?: ConnectionMode
  mode: WorkspaceLayout
  direction: WorkspaceDirection
  routing: WorkspaceRouting
  editable: boolean
  snap: boolean
  showLabels: boolean
  showEdges: boolean
  light: boolean
  theme: 'default' | 'ocean' | 'sunset' | 'orchid'
}

// 只生成单引号字符串字面量，连原始反斜杠也编码，避免再次解释 JSON 转义。
// 不把用户对象拼成 JS 对象字面量，JSON.parse 会把 __proto__ 保留为普通自有字段。
function literal(text: string): string {
  const escaped = text.replace(/[\\'\x60$<>&\u2028\u2029\r\n]/g, ch =>
    '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'))
  return "'" + escaped + "'"
}

function json(value: unknown): string {
  return 'JSON.parse(' + literal(JSON.stringify(value)) + ')'
}

export function generateSource(
  framework: 'vue' | 'react',
  data: StrataData,
  options: PlayOptions,
  positions?: ReadonlyMap<string, { x: number; y: number }>,
  styles?: ReadonlyMap<string, WorkspaceNodeStyle>,
  edgeStyles?: ReadonlyMap<string, WorkspaceEdgeStyle>,
  frames?: ReadonlyMap<string, WorkspaceFrame>,
  packageMode: 'full' | 'split' = 'full',
  lockedIds?: readonly string[],
): string {
  // Only these import paths change. The graph may itself contain package names.
  const headless = packageMode === 'split' ? '@dtjoy-graph/core/headless' : 'dtjoy-graph/headless'
  const ui = framework === 'vue' ? 'vue' : 'react'
  const workspace = (packageMode === 'split' ? '@dtjoy-graph/' : 'dtjoy-graph/') + ui + '/workspace'
  const { mode, direction, routing, light, theme, editable, snap, showLabels, showEdges } = options
  const ports = editable && showEdges
  const connectionCode = ports ? `
const rules = ${JSON.stringify(connectionRulesFor(options.connectionMode))} as const

function linked(graph: StrataData, source: string, target: string, ports?: WorkspacePortSelection): StrataData {
  const used = new Set(graph.relations.map(relationId))
  let next = 1
  while (used.has('edge-' + next)) next++
  const edge = { id: 'edge-' + next, source, target, ...ports, label: '调用' }
  return { ...graph, relations: [...graph.relations, edge] }
}` : ''
  const manual = positions?.size ? json(Array.from(positions, ([id, { x, y }]) => [id, { x, y }])) : ''
  // 只导出视图中受支持的字段。标识符固定，所有用户值都经 json 转义。
  const maps = []
  if (styles?.size) maps.push({
    name: 'nodeStyles', prop: 'node-styles', type: 'WorkspaceNodeStyle',
    rows: Array.from(styles, ([id, { color, shape, icon, template, statusKey, metricKey, metricLabel }]) =>
      [id, { color, shape, icon, template, statusKey, metricKey, metricLabel }]),
  })
  if (edgeStyles?.size) maps.push({
    name: 'edgeStyles', prop: 'edge-styles', type: 'WorkspaceEdgeStyle',
    rows: Array.from(edgeStyles, ([id, { color, pattern, width, flow, waypoints }]) => [id, { color, pattern, width, flow, waypoints }]),
  })
  if (frames?.size) maps.push({
    name: 'frames', prop: 'frames', type: 'WorkspaceFrame',
    rows: Array.from(frames, ([id, { title, color, members }]) => [id, { title, color, members }]),
  })
  const types = ['StrataData', 'WorkspacePosition', ...maps.map(m => m.type)]
  if (ports) types.push('WorkspacePortSelection')
  const declarations = maps.map(({ name, type, rows }) =>
    `\nconst ${name} = new Map<string, ${type}>(${json(rows)})`).join('')
  const locks = lockedIds?.length ? `\nconst lockedIds: string[] = ${json(lockedIds)}` : ''
  const shared = `const data: StrataData = ${json(data)}
const layout = { mode: ${literal(mode)}, direction: ${literal(direction)} } as const
const routing = ${literal(routing)}
const light = ${!!light}
const tokens = workspaceTokens(${literal(theme)}, light)
const initial = new Map<string, WorkspacePosition>(${manual})${declarations}${locks}
const first = data.nodes.slice(0, 1).map(node => node.id)${connectionCode}`

  if (framework === 'vue') {
    const bindings = maps.map(({ prop, name }) => ` :${prop}="${name}"`).join('') + (locks ? ' :locked-ids="lockedIds"' : '')
    return `<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { ${ports ? 'relationId, ' : ''}type ${types.join(', type ')} } from '${headless}'
import { WorkspaceCanvas, workspaceTokens } from '${workspace}'
import '${workspace}.css'

${shared}

const positions = shallowRef(initial)
const selectedIds = ref(first)
const edgeId = ref<string>()${ports ? `
const graph = shallowRef(data)
function connect(source: string, target: string, selection?: WorkspacePortSelection) {
  graph.value = linked(graph.value, source, target, selection)
}
` : ''}

function select(ids: string[]) {
  selectedIds.value = ids
  edgeId.value = undefined
}

function selectEdge(id: string) {
  selectedIds.value = []
  edgeId.value = id
}

function move(next: Map<string, WorkspacePosition> | null) {
  positions.value = next ?? new Map()
}
</script>

<template>
  <WorkspaceCanvas
    :data="${ports ? 'graph' : 'data'}" :layout="layout" :positions="positions"${bindings}${ports ? '\n    :connection-rules="rules" @connect="connect"' : ''}
    :tokens="tokens" :light="light" locale="zh-CN" style="height: 440px"
    :routing="routing" :read-only="${!editable}" :snap="${!!snap}"
    :show-labels="${!!showLabels}" :show-edges="${!!showEdges}"
    :selected-ids="selectedIds" :edge-id="edgeId"
    @selection-change="select" @edge="selectEdge" @positions="move"
  />
</template>
`
  }

  // React 的局部画布目前没有 showEdges / showLabels。仅在关闭时适配公开接口。
  const hiddenEdges = showEdges ? '' : `

// 先在完整图上计算布局，隐藏连线不会改变节点的自动位置。
const automatic = layoutWorkspace(data, layout)
const visible = { ...data, relations: [] }
const placed = new Map([...automatic, ...initial])`
  const hiddenLabels = showLabels ? '' : `
      renderEdgeLabel={() => null}
      renderNode={({ name, small }) => (
        <text y={4} textAnchor="middle" fill={tokens.text} fontSize={small ? 11 : 13}>
          {Array.from(name).slice(0, small ? 7 : 10).join('')}
        </text>
      )}`

  const view = ['positions']
  if (locks) view.push('lockedIds')
  if (!styles?.size) view.push('nodeStyles: new Map()')
  view.push(...maps.map(m => m.name))
  return `import * as React from 'react'
import { ${!showEdges ? 'layoutWorkspace, ' : ports ? 'relationId, ' : ''}type ${types.join(', type ')} } from '${headless}'
import { WorkspaceCanvas, workspaceTokens } from '${workspace}'
import '${workspace}.css'

${shared}${hiddenEdges}

type Selection = { selectedIds: string[]; edgeId?: string }

export default function App() {
  const [positions, setPositions] = React.useState(${showEdges ? 'initial' : 'placed'})
  const [selection, setSelection] = React.useState<Selection>({ selectedIds: first })${ports ? '\n  const [graph, setGraph] = React.useState(data)' : ''}

  return (
    <WorkspaceCanvas
      data={${!showEdges ? 'visible' : ports ? 'graph' : 'data'}} layout={layout} view={{ ${view.join(', ')} }}${ports ? `
      connectionRules={rules}
      onConnect={(source, target, selection) => setGraph(current => linked(current, source, target, selection))}` : ''}
      tokens={tokens} light={light} locale="zh-CN" style={{ height: 440 }}
      routing={routing} readOnly={${!editable}} snap={${!!snap}}
      {...selection}
      onSelect={selectedIds => setSelection({ selectedIds })}
      onEdge={edgeId => setSelection({ selectedIds: [], edgeId })}
      onPositions={next => setPositions(next ?? ${showEdges ? 'new Map()' : 'automatic'})}${hiddenLabels}
    />
  )
}
`
}
