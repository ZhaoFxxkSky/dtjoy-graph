import { h } from 'vue'
import { StrataCanvas, type StrataCanvasHandle, type StrataCanvasProps } from 'dtjoy-graph/vue'
import type { DataIssue, Strata, StrataData } from 'dtjoy-graph'
import { pathPlugin, type PathApi } from 'dtjoy-graph/path'

declare const data: StrataData
const plugins = [pathPlugin()] as const
export const props: StrataCanvasProps<typeof plugins> = {
  data, plugins,
  onReady: (strata: Strata, [path]: [PathApi]) => {
    path.play([])
    void strata.layers
  },
  onIssues: (issues: DataIssue[]) => void issues.length,
}
export const canvas = (graph: StrataData) => h(StrataCanvas, { data: graph })
export const instance = (handle: StrataCanvasHandle<typeof plugins>): Strata | null => handle.strata
// @ts-expect-error Vue canvas requires the data prop.
export const missingData: StrataCanvasProps = {}

import {
  WorkspaceCanvas, WorkspaceOverview, workspaceTokens, type WorkspaceCanvasHandle, type WorkspaceCanvasProps, type WorkspaceAlignment,
  type WorkspaceNodeRenderProps, type WorkspaceOverviewProps, type WorkspaceOverviewMetrics, type WorkspaceOverviewLOD, type WorkspaceTokens,
} from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

export function workspace(graph: StrataData) {
  const tokens: WorkspaceTokens = workspaceTokens('ocean', true, { layerColors: ['#007766'] })
  const selection = (id: string) => void id.toUpperCase()
  const props: WorkspaceCanvasProps = {
    data: graph, tokens, locale: 'zh-CN', selectedId: 'pay', readOnly: false,
    motion: { layout:300, enter:150, exit:120, transition:520, flow:true } satisfies import('dtjoy-graph/vue/workspace').WorkspaceMotionOptions,
    extensions: {
      nodes: new Map([['service', {
        render: p => h('text', p.name),
        spatial: p => ({ color:p.color, label:p.name, ring:p.highlighted, scale:p.selected ? 2 : 1 }),
      }]]),
      edges: new Map([['calls', {
        style: { pattern: 'dashed', width: 2 },
        overlay: p => h('path', {d:p.path, 'stroke-width':p.strokeWidth}),
        spatial: p => ({ arc:p.highlighted ? 2 : 1, width:p.selected ? 4 : 2 }),
        label: p => h('text', p.label),
        onActivate: p => !p.readOnly && p.relation.source !== p.id,
      }]]),
    } satisfies import('dtjoy-graph/vue/workspace').WorkspaceExtensions,
    routing: 'orthogonal', snap: true, snapThreshold: 6, minimap: true, hideControls: true,
    selectedIds: ['pay', 'cart'] as const, onSelectionChange: ids => void ids.map(selection),
    layout: { mode: 'layered', direction: 'TB' }, positions: new Map([['pay', { x: 1, y: 2 }]]),
    onSelect: selection, onEdge: selection,
    onPositions: next => void next?.get('pay')?.x,
  }
  const lod: WorkspaceOverviewLOD = { detailZoom: 0.25, maxEdges: 500, maxLabels: 64 }
  const overview: WorkspaceOverviewProps = {
    data: graph, tokens, positions: props.positions, selectedId: props.selectedId,
    focusId: 'pay', focusKey: 1, layout: { mode: 'radial', root: 'pay' }, onSelect: selection,
    lod, onMetrics: (metrics: WorkspaceOverviewMetrics) => void [metrics.level, metrics.drawnLabels],
  }
  return [
    h(WorkspaceCanvas, props, {
      node: ({ node, name, width, height, layerName, color, selected }: WorkspaceNodeRenderProps) =>
        h('text', { id: node.id, fill: color, x: width / 2, y: height / 2 }, selected ? name : layerName),
      badge: ({color}: WorkspaceNodeRenderProps) => h('circle', {r:6, fill:color}),
      'edge-label': (p: import('dtjoy-graph/vue/workspace').WorkspaceEdgeRenderProps) => h('text', p.label),
      'node-actions': ({name, locked, readOnly, collapsed}: WorkspaceNodeRenderProps) =>
        h('button', {type:'button', disabled:readOnly || locked}, collapsed ? 'Expand' : name),
    }),
    h(WorkspaceOverview, overview),
  ]
}
export function align(instance: InstanceType<typeof WorkspaceCanvas>, command: WorkspaceAlignment) {
  const handle: WorkspaceCanvasHandle = instance
  const changed: boolean = handle.align(command)
  const options: import('dtjoy-graph/vue/workspace').WorkspaceOverlapOptions = { ids:['pay'] }
  const plan: import('dtjoy-graph/headless').WorkspaceOverlapResult = instance.resolveOverlaps({ ...options, preview:true })
  const focused: boolean = handle.focusNode('pay')
  handle.zoom(1.25)
  const shared: import('dtjoy-graph/headless').WorkspaceAlignment = command
  // @ts-expect-error Vue commands use the same alignment vocabulary as the headless API.
  instance.align('justify')
  // @ts-expect-error The zoom factor must be a number.
  instance.zoom('150%')
  // @ts-expect-error Node ids are strings.
  instance.focusNode(1)
  return { changed, shared, focused, plan, report:instance.getRoutingReport() }
}
// @ts-expect-error The minimap is toggled with a boolean.
export const badMinimap: WorkspaceCanvasProps = { data, minimap: 'yes' }
// @ts-expect-error Vue does not accept arbitrary routing values.
export const badRouting: WorkspaceCanvasProps = { data, routing: 'diagonal' }
// @ts-expect-error A Vue workspace requires graph data.
export const noWorkspaceGraph: WorkspaceCanvasProps = { readOnly: false }
// @ts-expect-error An overview selects a single id.
export const invalidOverview: WorkspaceOverviewProps = { data, selectedId: ['pay'] }
