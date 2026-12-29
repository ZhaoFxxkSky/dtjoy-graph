import { renderToStaticMarkup } from 'react-dom/server'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import type { StrataData } from '../packages/core/src/types'
import {
  workspaceEdge, type WorkspaceExtensions, type WorkspaceEdgeRenderProps,
} from '../packages/core/src/bindings/workspace-extensions'
import { WorkspaceCanvas as ReactCanvas } from '../packages/react/src/workspace'
import { WorkspaceCanvas as VueCanvas } from '../packages/vue/src/workspace'

const data: StrataData = {
  version: 2, layers: [{ id: 'api', name: 'API' }],
  nodes: [
    { id: 'a', label: 'Order', layer: 'api', type: 'service' },
    { id: 'b', label: 'Stock', layer: 'api', type: 'store' },
    { id: 'c', label: 'Item', layer: 'api' },
  ],
  relations: [
    { id: 'one', source: 'a', target: 'b', type: 'calls', label: 'GET' },
    { id: 'two', source: 'b', target: 'c', label: 'PUT' },
  ],
}
const edgeStyles = new Map([['one', { width: 4 }]])
function extensions<T>(text: (s: string) => T): WorkspaceExtensions<T> {
  return {
    nodes: new Map([['service', { render: p => text('extension-' + p.name) }]]),
    edges: new Map([['calls', {
      style: { color: '#126859', width: 2, pattern: 'dotted', flow: 'slow' },
      overlay: p => text([p.id, p.strokeWidth, p.readOnly, p.routing].join('/')),
      label: p => text('typed-' + p.label + '-' + p.style?.color),
    }]]),
  }
}
const renderers = {
  react(enabled: boolean) {
    const text = (s: string) => <text>{s}</text>
    const legacy = (type: string) => () => text('legacy-' + type)
    return renderToStaticMarkup(<ReactCanvas data={data} view={{edgeStyles, positions: new Map(), nodeStyles: new Map()}} routing="orthogonal" readOnly
      extensions={enabled ? extensions(text) : undefined}
      nodeRenderers={new Map([['service', legacy('service')], ['store', legacy('store')]])}
      renderNode={p => text('generic-' + p.name)}
      renderEdgeLabel={p => text('generic-' + p.label)} />)
  },
  vue(enabled: boolean) {
    const text = (s: string) => h('text', s)
    const legacy = (type: string) => () => text('legacy-' + type)
    return renderToString(createSSRApp({ render: () => h(VueCanvas, {
      data, edgeStyles, routing: 'orthogonal', readOnly: true,
      extensions: enabled ? extensions(text) : undefined,
      nodeRenderers: new Map([['service', legacy('service')], ['store', legacy('store')]]),
    }, {
      node: ({name}: {name: string}) => text('generic-' + name),
      'edge-label': (p: WorkspaceEdgeRenderProps) => text('generic-' + p.label),
    }) }))
  },
}

describe.each(['react', 'vue'] as const)('%s workspace extensions', framework => {
  const render = renderers[framework]
  it('resolves typed content before existing renderers and slots', async () => {
    const html = await render(true)
    expect(html).toContain('extension-Order')
    expect(html).toContain('legacy-store')
    expect(html).toContain('generic-Item')
    expect(html).toContain('typed-GET-#126859')
    expect(html).toContain('generic-PUT')
    expect(html).not.toMatch(/legacy-service|generic-GET/)
    const plain = await render(false)
    expect(plain).toContain('legacy-service')
    expect(plain).toContain('generic-GET')
    expect(plain).not.toMatch(/extension-Order|ec-edge-overlay|typed-GET|#126859/)
  })
  it('merges per-id width over type defaults and passes the read-only route to the overlay', async () => {
    const html = await render(true)
    expect(html).toContain('one/4/true/orthogonal')
    expect(html).toContain('stroke-dasharray="0.1 8"')
    expect(html).toContain('data-flow="slow"')
    expect(html.match(/class="ec-edge-overlay"/g)).toHaveLength(1)
  })
})

it('keeps manual waypoints and explicit off/solid settings without changing either source', () => {
  const defaults = Object.freeze({pattern: 'dashed', flow: 'fast', width: 3} as const)
  const style = Object.freeze({pattern: 'solid', flow: 'off', waypoints: [{x:2, y:3}]} as const)
  const paint = workspaceEdge({edges: new Map([['calls', {style: defaults}]])}, {
    relation: data.relations[0], id: 'one', label: 'GET', path: 'M2 3 L2 5',
    selected: false, near: true, small: false, readOnly: false, blocked: false,
    routing: 'smart', style: {...style, waypoints: [...style.waypoints]},
  }, 2)
  expect(paint).toMatchObject({width: 3, duration: 0, dash: undefined, style: {...style, width:3}})
})
