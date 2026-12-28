import { describe, expect, it, vi } from 'vitest'
import { createRenderer, createSSRApp, h, nextTick, shallowRef, type VNode } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { StrataData } from '../packages/core/src/types'
import type { WorkspaceEdgeStyle, WorkspaceNodeStyle } from '../packages/core/src/workspace'
import { attachOverview } from '../packages/core/src/bindings/overview-camera'
import { workspacePortRoute } from '../packages/core/src/workspace-port-route'
import { createSmartWorkspaceRouter } from '../packages/core/src/workspace-smart'
import {
  WorkspaceCanvas, WorkspaceOverview, workspaceTokens,
  type WorkspaceCanvasHandle, type WorkspaceCanvasProps, type WorkspaceNodeRenderProps, type WorkspaceOverviewProps,
  type WorkspaceNodeRenderer, type WorkspaceNodePorts, type WorkspacePortSelection,
  type WorkspaceOverlapOptions, type WorkspaceOverlapResult, type WorkspaceRouting,
} from '../packages/vue/src/workspace'

const data: StrataData = {
  version: 2, layers: [{ id: 'service', name: { en: 'Service', 'zh-CN': '服务' } }],
  nodes: [
    { id: 'shop', layer: 'service', label: { en: 'Shop', 'zh-CN': '商城' } },
    { id: 'order', layer: 'service', label: 'Order' },
  ],
  relations: [{ source: 'shop', target: 'order', label: { en: 'calls', 'zh-CN': '调用' } }],
}
const render = (factory: () => VNode) => renderToString(createSSRApp({ render: factory }))
const outputs: WorkspaceNodePorts = { outputs: ['success', 'cancel', 'timeout'] }
const inputs: WorkspaceNodePorts = { inputs: ['new', 'review', 'retry'] }
const named: StrataData = {
  ...data,
  nodes: [{ ...data.nodes[0], type: 'source', ports: outputs }, { ...data.nodes[1], type: 'sink', ports: inputs }],
  relations: [{ ...data.relations[0], id: 'manual', sourcePort: 'cancel', targetPort: 'review' }],
}
const namedPositions = new Map([['shop', { x: 0, y: 0 }], ['order', { x: 260, y: 40 }]])
const namedBoxes = new Map(Array.from(namedPositions, ([id, p]) => [id, { ...p, w: 146, h: 60 }]))

// Drive Vue events and exposed methods without requiring a browser or global DOM.
function mountCanvas(props: () => WorkspaceCanvasProps) {
  type Element = Record<string, unknown>
  const elements: Element[] = []
  const renderer = createRenderer<Element, Element>({
    createElement() {
      const el: Element = {}
      elements.push(el)
      return el
    },
    createText: () => ({}), createComment: () => ({}),
    patchProp(el, key, _prev, next) { el[key] = next },
    insert() {}, remove(el) { if (elements.includes(el)) elements.splice(elements.indexOf(el), 1) }, setText() {}, setElementText() {},
    parentNode: () => null, nextSibling: () => null,
  })
  const handle = shallowRef<WorkspaceCanvasHandle>()
  const app = renderer.createApp({ render: () => h(WorkspaceCanvas, { ...props(), ref: handle }) })
  app.mount({})
  const get = (cls: string, id?: string, name?: string) => elements.find(el => el.class === cls &&
    (id === undefined || el['data-node-id'] === id || el['data-port-id'] === id || el['data-input-id'] === id) &&
    (name === undefined || el['data-port-name'] === name))!
  function fire(cls: string, key: string, event?: object, id?: string, name?: string) {
    const listener = get(cls, id, name)[key]
    if (typeof listener !== 'function') throw new Error('Missing ' + cls + ' ' + key)
    listener(event)
  }
  return { app, handle, get, fire }
}

describe('native Vue workspaces', () => {
  it('prefers registered node renderers over slots and retains cards, named sockets and the default fallback', async () => {
    const nodeRenderers = new Map<string, WorkspaceNodeRenderer>([
      ['source', ({ name, selected }) => [h('text', 'source/' + name), h('text', 'active/' + selected)]],
    ])
    const props = { data: named, positions: namedPositions, selectedId: 'shop', nodeRenderers, readOnly: false,
      onConnect: vi.fn(), locale: 'zh-CN' as const }
    const html = await render(() => h(WorkspaceCanvas, props, {
      node: ({ node }: WorkspaceNodeRenderProps) => h('text', 'slot/' + node.id),
    }))
    expect(html).toContain('source/商城')
    expect(html).toContain('active/true')
    expect(html).toContain('slot/order')
    expect(html).not.toContain('slot/shop')
    expect(html.match(/class="ec-card"/g)).toHaveLength(2)
    expect(html.match(/data-port-id="shop"/g)).toHaveLength(3)
    expect(html.match(/data-input-id="order"/g)).toHaveLength(3)
    expect(html).toContain('aria-label="从此节点连线 商城 · timeout"')
    expect(html).toContain('aria-label="连接到 Order · review"')
    const fallback = await render(() => h(WorkspaceCanvas, { ...props, readOnly: true }))
    expect(fallback).toContain('ec-name')
    expect(fallback).not.toContain('data-input-id')
    expect(fallback).not.toContain('data-port-id')
    nodeRenderers.set('sink', ({ width, height }) => h('text', width + ' by ' + height))
    expect(await render(() => h(WorkspaceCanvas, props))).toContain('146 by 60')
  })

  it('renders one localized position lock independently of custom card content and named ports', async () => {
    const html = await render(() => h(WorkspaceCanvas, {
      data: named, readOnly: false, onConnect: vi.fn(), lockedIds: ['outside', 'shop', 'shop'],
      nodeRenderers: new Map([['source', () => h('text', 'Shop entry')]]),
    }))
    expect(html.match(/data-locked="true"/g)).toHaveLength(1)
    expect(html).toContain('aria-label="Shop · shop · Position locked"')
    expect(html).toContain('aria-label="Order · order"')
    expect(html).toContain('<text>Shop entry</text>')
    expect(html.match(/data-port-id="shop"/g)).toHaveLength(3)
    expect(html.match(/class="ec-lock"/g)).toHaveLength(1)
  })

  it('routes named edges at the selected heights, sharing offsets with the editable preview', async () => {
    const onConnect = vi.fn(), onConnectRejected = vi.fn()
    const orthogonal = shallowRef(false)
    const { app, get, fire } = mountCanvas(() => ({
      data: named, positions: namedPositions, readOnly: false, onConnect, onConnectRejected,
      routing: orthogonal.value ? 'orthogonal' : 'curve', connectionRules: { allowParallel: false },
    }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 1, b: 0, inverse: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) })
    const pointer = (clientX: number, clientY: number) => ({ clientX, clientY, button: 0, pointerId: 3 })
    const planned = (targetPort: string) =>
      workspacePortRoute(named, { ...named.relations[0], targetPort }, namedBoxes, 0, orthogonal.value)!.d
    try {
      expect(get('ec-edge')['data-routing']).toBe('curve')
      expect(get('ec-link').d).toBe(planned('review'))
      expect(get('ec-port', 'shop', 'success').transform).toBe('translate(73 -20)')
      expect(get('ec-port', 'shop', 'timeout').transform).toBe('translate(73 20)')
      expect(get('ec-port ec-input', 'order', 'retry').transform).toBe('translate(187 60)')
      orthogonal.value = true
      await nextTick()
      expect(get('ec-edge')['data-routing']).toBe('orthogonal')
      expect(get('ec-link').d).toBe(planned('review'))
      fire('ec-port', 'onPointerdown', pointer(73, 20), 'shop', 'timeout')
      fire('ec-canvas', 'onPointermove', pointer(115, 12))
      await nextTick()
      expect(get('ec-preview').d).toMatch(/^M73 20 /)
      fire('ec-canvas', 'onPointercancel', pointer(115, 12))
      fire('ec-port', 'onPointerdown', pointer(73, 0), 'shop', 'cancel')
      fire('ec-canvas', 'onPointermove', pointer(187, 40))
      await nextTick()
      expect(get('ec-preview').d).toBe(planned('review'))
      expect(get('ec-connection-issue')['data-code']).toBe('parallel')
      expect(onConnectRejected).not.toHaveBeenCalled()
      fire('ec-canvas', 'onPointermove', pointer(187, 60))
      await nextTick()
      expect(get('ec-preview').d).toBe(planned('retry'))
      expect(get('ec-port ec-input', 'order', 'retry')['aria-pressed']).toBe('true')
      expect(get('ec-connection-issue')).toBeUndefined()
      fire('ec-canvas', 'onPointerup', pointer(187, 60))
      expect(onConnect).toHaveBeenCalledExactlyOnceWith('shop', 'order', { sourcePort: 'cancel', targetPort: 'retry' })
      expect(onConnectRejected).not.toHaveBeenCalled()
    } finally { app.unmount() }
  })

  it('routes named port hits and previews the new parallel edge in its own smart lane', async () => {
    const graph = { ...named, nodes: [...named.nodes, { id: 'wall', label: 'Wall', layer: 'service' }] }
    const positions = new Map([['shop', { x: 0, y: 0 }], ['wall', { x: 240, y: 0 }], ['order', { x: 480, y: 0 }]])
    const onConnect = vi.fn()
    const route = createSmartWorkspaceRouter(graph,
      new Map([...positions].map(([id, p]) => [id, { ...p, w: 146, h: 60 }])))
    const line = route(graph.relations[0])
    const { app, handle, get, fire } = mountCanvas(() => ({ data: graph, positions, routing: 'smart', readOnly: false, onConnect }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 1, b: 0, inverse: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) })
    const pointer = (clientX: number) => ({ clientX, clientY: 0, button: 0, pointerId: 3 })
    try {
      expect(get('ec-edge')['data-routing']).toBe('smart')
      expect(get('ec-link').d).toBe(line.d)
      expect(get('ec-hit').d).toBe(line.d)
      expect(handle.value!.getRoutingReport()).toEqual([{ id: 'manual', blocked: false, obstacleIds: ['wall'] }])
      fire('ec-port', 'onPointerdown', pointer(73), 'shop', 'cancel')
      fire('ec-canvas', 'onPointermove', pointer(407))
      await nextTick()
      expect(get('ec-preview').d).toBe(route(graph.relations[0], 6).d)
      fire('ec-canvas', 'onPointerup', pointer(407))
      expect(onConnect).toHaveBeenCalledExactlyOnceWith('shop', 'order', { sourcePort: 'cancel', targetPort: 'review' })
    } finally { app.unmount() }
  })

  it('keeps rejection feedback when a connected port disappears during a smart preview', async () => {
    const graph = shallowRef<StrataData>({ ...named, relations: [] })
    const onConnect = vi.fn(), onConnectRejected = vi.fn()
    const { app, get, fire } = mountCanvas(() => ({
      data: graph.value, positions: namedPositions, routing: 'smart', readOnly: false, onConnect, onConnectRejected,
    }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 1, b: 0, inverse: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) })
    const end = { clientX: 187, clientY: 40, pointerId: 1 }
    try {
      fire('ec-port', 'onPointerdown', { clientX: 73, clientY: 0, button: 0, pointerId: 1 }, 'shop', 'cancel')
      fire('ec-canvas', 'onPointermove', end)
      await nextTick()
      expect(get('ec-preview')).toBeDefined()
      graph.value = { ...graph.value, nodes: [{ ...named.nodes[0], ports: { outputs: ['success'] } }, named.nodes[1]] }
      await nextTick()
      expect(get('ec-preview')).toBeUndefined()
      expect(get('ec-connection-issue')['data-code']).toBe('source-port')
      fire('ec-canvas', 'onPointerup', end)
      expect(onConnectRejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'source-port' }))
      expect(onConnect).not.toHaveBeenCalled()
    } finally { app.unmount() }
  })

  it('selects inputs with taps and keyboard, defaults card clicks to the first input and preserves two-argument calls', async () => {
    const graph = shallowRef(named)
    const calls: unknown[][] = []
    const onConnect = (...args: [string, string, WorkspacePortSelection?]) => { calls.push(args) }
    const onSelect = vi.fn(), onConnectRejected = vi.fn()
    const { app, get, fire } = mountCanvas(() => ({ data: graph.value, readOnly: false, onConnect, onSelect,
      onConnectRejected, connectionRules: { checks: [({ ports }) => ports.targetPort === 'review' ? 'restricted' : undefined] } }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 1, b: 0 })
    const tap = (cls: string, id: string, name?: string) => {
      const e = { button: 0, pointerType: 'touch', pointerId: 5, clientX: 0, clientY: 0 }
      fire(cls, 'onPointerdown', e, id, name)
      fire('ec-canvas', 'onPointerup', e)
    }
    const enter = (cls: string, id: string, name?: string) =>
      fire(cls, 'onKeydown', { key: 'Enter', preventDefault: vi.fn() }, id, name)
    try {
      tap('ec-port ec-input', 'order', 'retry')
      expect(onSelect).toHaveBeenCalledExactlyOnceWith('order')
      tap('ec-port', 'shop', 'success')
      tap('ec-port ec-input', 'order', 'retry')
      enter('ec-port', 'shop', 'cancel')
      enter('ec-port ec-input', 'order', 'review')
      expect(onConnectRejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'custom', message: 'restricted' }))
      enter('ec-port', 'shop', 'timeout')
      enter('ec-node', 'order')
      enter('ec-port', 'order')
      enter('ec-port ec-input', 'order', 'retry')
      enter('ec-port', 'shop', 'success')
      enter('ec-node', 'shop')
      graph.value = data
      await nextTick()
      enter('ec-port', 'shop')
      enter('ec-node', 'order')
      expect(calls).toStrictEqual([
        ['shop', 'order', { sourcePort: 'success', targetPort: 'retry' }],
        ['shop', 'order', { sourcePort: 'timeout', targetPort: 'new' }],
        ['order', 'order', { targetPort: 'retry' }],
        ['shop', 'shop', { sourcePort: 'success' }],
        ['shop', 'order'],
      ])
      expect(onSelect).toHaveBeenCalledOnce()
    } finally { app.unmount() }
  })

  it('only exposes localized connection ports when editing and the host supplies onConnect', async () => {
    const onConnect = vi.fn()
    for (const props of [{ onConnect }, { readOnly: false }, { readOnly: false, onConnect: undefined }]) {
      expect(await render(() => h(WorkspaceCanvas, { data, ...props }))).not.toContain('ec-port')
    }
    const html = await render(() => h(WorkspaceCanvas, { data, onConnect, readOnly: false, locale: 'zh-CN' }))
    expect(html.match(/data-port-id=/g)).toHaveLength(2)
    expect(html).toContain('data-port-id="shop"')
    expect(html).toContain('aria-label="从此节点连线 商城"')
    expect(html).not.toContain('ec-preview')
    expect(onConnect).not.toHaveBeenCalled()
  })

  it('uses inverse screen coordinates and rechecks rules on release without moving or selecting nodes', async () => {
    const positions = new Map([['shop', { x: 0, y: 0 }], ['order', { x: 200, y: 20 }]])
    const onConnect = vi.fn(), onConnectRejected = vi.fn(), onPositions = vi.fn(), onSelect = vi.fn()
    const allow = shallowRef(false)
    const { app, get, fire, handle } = mountCanvas(() => ({ data, positions, locale: 'zh-CN', readOnly: false,
      onConnect, onConnectRejected, onPositions, onSelect, connectionRules: { allowParallel: allow.value } }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 2, b: 0, inverse: () => ({ a: 0.5, b: 0, c: 0, d: 0.5, e: -80, f: -90 }) })
    const start = { button: 0, pointerId: 1, clientX: 306, clientY: 180 }
    const end = { ...start, clientX: 560, clientY: 220 }
    try {
      handle.value!.zoom(2)
      fire('ec-port', 'onPointerdown', start, 'shop')
      fire('ec-canvas', 'onPointermove', end)
      await nextTick()
      expect(get('ec-preview').d).toMatch(/^M73 0 C/)
      expect(get('ec-preview')['data-invalid']).toBe('true')
      expect(get('ec-node', 'order')['data-target']).toBe('true')
      expect(get('ec-node', 'order')['data-invalid']).toBe('true')
      expect(get('ec-connection-issue')['data-code']).toBe('parallel')
      expect(onConnectRejected).not.toHaveBeenCalled()
      fire('ec-canvas', 'onPointerup', end)
      fire('ec-canvas', 'onLostpointercapture', end)
      await nextTick()
      expect(onConnectRejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        code: 'parallel', from: 'shop', to: 'order', message: expect.stringMatching(/[\u4e00-\u9fff]/),
      }))
      expect(onConnect).not.toHaveBeenCalled()
      expect(get('ec-preview')).toBeUndefined()
      expect(get('ec-connection-issue').role).toBe('status')
      fire('ec-port', 'onPointerdown', start, 'shop')
      fire('ec-canvas', 'onPointermove', end)
      allow.value = true
      await nextTick()
      expect(get('ec-connection-issue')).toBeUndefined()
      fire('ec-canvas', 'onPointerup', end)
      await nextTick()
      expect(onConnect).toHaveBeenCalledExactlyOnceWith('shop', 'order')
      expect(onConnectRejected).toHaveBeenCalledOnce()
      expect(onPositions).not.toHaveBeenCalled()
      expect(onSelect).not.toHaveBeenCalled()
      expect(handle.value!.getPositions()).toEqual(positions)
      expect(data.relations).toHaveLength(1)
    } finally { app.unmount() }
  })

  it('keeps a clicked port armed through lost capture and cancels cleanly on Escape or disabled gestures', async () => {
    const events = new EventTarget()
    vi.stubGlobal('window', events)
    const onConnect = vi.fn(), onSelect = vi.fn(), onPositions = vi.fn(), onConnectRejected = vi.fn()
    const enabled = shallowRef(true), readOnly = shallowRef(false)
    const { app, get, fire } = mountCanvas(() => ({ data, readOnly: readOnly.value, onSelect, onPositions,
      onConnect: enabled.value ? onConnect : undefined, onConnectRejected }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 2, b: 0 })
    const click = { button: 0, pointerId: 1, clientX: 100, clientY: 150 }
    const press = (cls: string, id: string) => {
      fire(cls, 'onPointerdown', click, id)
      fire('ec-canvas', 'onPointerup', click)
      fire('ec-canvas', 'onLostpointercapture', click)
    }
    try {
      press('ec-port', 'shop')
      await nextTick()
      expect(get('ec-port', 'shop')['aria-pressed']).toBe('true')
      press('ec-node', 'order')
      expect(onConnect).toHaveBeenCalledExactlyOnceWith('shop', 'order')
      expect(onSelect).not.toHaveBeenCalled()
      press('ec-port', 'shop')
      events.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape' }))
      press('ec-node', 'order')
      expect(onSelect).toHaveBeenCalledExactlyOnceWith('order')
      press('ec-port', 'shop')
      enabled.value = false
      await nextTick()
      expect(get('ec-port')).toBeUndefined()
      expect(get('ec-cancel')).toBeUndefined()
      enabled.value = true
      await nextTick()
      fire('ec-port', 'onPointerdown', click, 'shop')
      fire('ec-canvas', 'onPointercancel', click)
      fire('ec-canvas', 'onPointerup', click)
      expect(onConnect).toHaveBeenCalledOnce()
      fire('ec-node', 'onPointerdown', click, 'order')
      fire('ec-canvas', 'onPointerup', { ...click, clientX: 124 })
      expect(onPositions).toHaveBeenCalledOnce()
      press('ec-port', 'order')
      readOnly.value = true
      await nextTick()
      expect(get('ec-port')).toBeUndefined()
      expect(get('ec-cancel')).toBeUndefined()
      expect(onConnectRejected).not.toHaveBeenCalled()
    } finally { app.unmount(); vi.unstubAllGlobals() }
  })

  it('cancels a drag back to its source by default and honors explicit self-link rules', async () => {
    const positions = new Map([['shop', { x: 0, y: 0 }], ['order', { x: 200, y: 0 }]])
    const allow = shallowRef<boolean>()
    const onConnect = vi.fn(), onConnectRejected = vi.fn()
    const { app, get, fire } = mountCanvas(() => ({ data, readOnly: false, positions, onConnect, onConnectRejected,
      connectionRules: allow.value === undefined ? undefined : { allowSelf: allow.value },
      nodeStyles: new Map([['shop', { color: '#158072' }]]),
    }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 1, b: 0, inverse: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) })
    const drag = () => {
      fire('ec-port', 'onPointerdown', { pointerId: 2, button: 0, clientX: 73, clientY: 0 }, 'shop')
      fire('ec-canvas', 'onPointerup', { pointerId: 2, clientX: 0, clientY: 0 })
    }
    try {
      expect(get('ec-port', 'shop').style).toEqual({ '--ec-tone': '#158072' })
      drag()
      expect(onConnect).not.toHaveBeenCalled()
      expect(onConnectRejected).not.toHaveBeenCalled()
      allow.value = true
      await nextTick()
      drag()
      expect(onConnect).toHaveBeenCalledExactlyOnceWith('shop', 'shop')
      allow.value = false
      await nextTick()
      drag()
      expect(onConnectRejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'self' }))
      expect(onConnect).toHaveBeenCalledOnce()
    } finally { app.unmount() }
  })

  it('supports keyboard targets, self links, localized rule overrides and stable coordinates on acceptance', async () => {
    const graph = shallowRef(data), preventDefault = vi.fn(), onSelect = vi.fn(), onPositions = vi.fn()
    const onConnectRejected = vi.fn(), acyclic = shallowRef(true), onConnect = vi.fn((source: string, target: string) => {
      graph.value = { ...data, relations: [{ source, target }] }
    })
    const { app, get, fire, handle } = mountCanvas(() => ({ data: graph.value, locale: 'zh-CN', readOnly: false,
      onConnect, onSelect, onPositions, onConnectRejected, connectionRules: { acyclic: acyclic.value, locale: 'en' } }))
    const key = (cls: string, id: string, key: string) => fire(cls, 'onKeydown', { key, preventDefault }, id)
    const focus = vi.fn()
    get('ec-canvas').querySelectorAll = () => [{ dataset: { nodeId: 'shop' }, focus }]
    try {
      const positions = handle.value!.getPositions()
      key('ec-port', 'order', ' ')
      key('ec-port', 'order', 'ArrowLeft')
      await nextTick()
      expect(focus).toHaveBeenCalledOnce()
      expect(get('ec-node', 'shop')['data-invalid']).toBe('true')
      key('ec-node', 'shop', 'Enter')
      expect(onConnectRejected).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        from: 'order', to: 'shop', code: 'cycle', message: expect.stringMatching(/cycle/),
      }))
      expect(onConnect).not.toHaveBeenCalled()
      acyclic.value = false
      await nextTick()
      key('ec-port', 'order', 'Enter')
      key('ec-node', 'order', ' ')
      await nextTick()
      expect(onConnect).toHaveBeenCalledExactlyOnceWith('order', 'order')
      expect(handle.value!.getPositions()).toEqual(positions)
      expect(onSelect).not.toHaveBeenCalled()
      expect(onPositions).not.toHaveBeenCalled()
    } finally { app.unmount() }
  })

  it('server-renders an optional, localized sibling minimap independently of the toolbar', async () => {
    const defaults = await render(() => h(WorkspaceCanvas, { data }))
    expect(defaults).toContain('class="ec-controls"')
    expect(defaults).not.toContain('ec-minimap')
    const zh = await render(() => h(WorkspaceCanvas, {
      data, locale: 'zh-CN', minimap: true, selectedId: 'shop', hideControls: true,
    }))
    expect(zh).not.toContain('ec-controls')
    expect(zh.indexOf('class="ec-minimap"')).toBeGreaterThan(zh.indexOf('</svg>'))
    expect(zh).toContain('aria-label="小地图"')
    expect(zh).toContain('class="ec-map-window"')
    expect(zh).toContain('data-map-id="shop" data-active="true"')
    expect(zh).toContain('data-map-id="order" data-active="false"')
    expect(zh.slice(zh.indexOf('ec-minimap'))).toContain('<line')
    expect(zh).not.toMatch(/NaN|Infinity/)
    const en = await render(() => h(WorkspaceCanvas, { data, minimap: true, showEdges: false }))
    expect(en).toContain('aria-label="Minimap"')
    expect(en).not.toContain('<line')
    const empty = { ...data, nodes: [], relations: [] }
    expect(await render(() => h(WorkspaceCanvas, { data: empty, minimap: true }))).not.toContain('ec-minimap')
  })

  it('zooms, focuses and pans without changing positions or selection in read-only mode', async () => {
    const positions = new Map([['shop', { x: 0, y: 0 }], ['order', { x: 400, y: 100 }]])
    const onSelect = vi.fn(), onPositions = vi.fn(), onSelectionChange = vi.fn()
    const { app, handle, get, fire } = mountCanvas(() => ({
      data, positions, onPositions, onSelect, onSelectionChange, selectedIds: ['shop'], minimap: true, hideControls: true,
    }))
    const box = () => String(get('ec-canvas').viewBox).split(' ').map(Number)
    const center = ([x, y, w, h]: number[]) => [x + w / 2, y + h / 2]
    const key = async (key: string, shiftKey = false) => {
      fire('ec-minimap', 'onKeydown', { key, shiftKey, preventDefault: vi.fn(), stopPropagation: vi.fn() })
      await nextTick()
    }
    try {
      const api = handle.value!, before = box()
      const fullWidth = Number(get('ec-map-window').width)
      expect(api.focusNode('unknown')).toBe(false)
      for (const factor of [-1, 0, NaN, Infinity]) api.zoom(factor)
      await nextTick()
      expect(box()).toEqual(before)
      api.zoom(2)
      await nextTick()
      expect(box()[2]).toBeCloseTo(before[2] / 2)
      expect(center(box())).toEqual(center(before))
      expect(Number(get('ec-map-window').width)).toBeLessThan(fullWidth)
      await key('ArrowRight')
      expect(center(box())[0]).toBeCloseTo(center(before)[0] + box()[2] * 0.2)
      await key('ArrowDown', true)
      expect(center(box())[1]).toBeCloseTo(center(before)[1] + box()[3] * 0.6)
      await key('Home')
      expect(box()).toEqual(before)
      await key('=')
      expect(box()[2]).toBeCloseTo(before[2] / 1.5)
      await key('-')
      expect(box()[2]).toBeCloseTo(before[2])
      expect(api.focusNode('order')).toBe(true)
      await nextTick()
      expect(center(box())).toEqual([400, 100])
      expect(box()[2]).toBeLessThan(before[2])
      api.zoom(Number.MAX_VALUE)
      await nextTick()
      expect(box()[2]).toBeCloseTo(before[2] / 10)
      api.zoom(Number.MIN_VALUE)
      await nextTick()
      expect(box()[2]).toBeCloseTo(before[2] * 4)
      api.fit()
      await nextTick()
      expect(box()).toEqual(before)
      expect(api.getPositions()).toEqual(positions)
      expect(get('ec-map-node')['data-active']).toBe('true')
      expect(onSelect).not.toHaveBeenCalled()
      expect(onSelectionChange).not.toHaveBeenCalled()
      expect(onPositions).not.toHaveBeenCalled()
    } finally { app.unmount() }
  })

  it('tracks the layout, observes only active minimaps and releases the observer on unmount', async () => {
    const observe = vi.fn(), disconnect = vi.fn()
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('ResizeObserver', class {
      observe = observe
      disconnect = disconnect
    })
    const enabled = shallowRef(false), direction = shallowRef<'LR' | 'TB'>('LR')
    const { app, handle, get } = mountCanvas(() => ({ data, minimap: enabled.value, layout: { direction: direction.value } }))
    try {
      expect(observe).not.toHaveBeenCalled()
      handle.value!.zoom(2)
      enabled.value = true
      await nextTick()
      expect(observe).toHaveBeenCalledExactlyOnceWith(get('ec-canvas'))
      const x = get('ec-map-node').x
      const zoomed = get('ec-canvas').viewBox
      direction.value = 'TB'
      await nextTick()
      expect(get('ec-map-node').x).not.toBe(x)
      expect(get('ec-canvas').viewBox).not.toBe(zoomed)
      const fitted = get('ec-canvas').viewBox
      handle.value!.fit()
      enabled.value = false
      await nextTick()
      expect(get('ec-canvas').viewBox).toBe(fitted)
      expect(disconnect).toHaveBeenCalledOnce()
      enabled.value = true
      await nextTick()
      expect(observe).toHaveBeenCalledTimes(2)
    } finally { app.unmount(); vi.unstubAllGlobals() }
    expect(disconnect).toHaveBeenCalledTimes(2)
  })

  it('styles original and implicit links independently without starting particles during SSR', async () => {
    const graph = { ...data, relations: [
      ...data.relations,
      { id: '__proto__', source: 'shop', target: 'order' },
      { id: 'back', source: 'order', target: 'shop' },
    ] }
    const edgeStyles = new Map<string, WorkspaceEdgeStyle>([
      ['shop||order', { width: 4, color: '#aabbcc', pattern: 'dashed', flow: 'off' }],
      ['__proto__', { width: 2.5, pattern: 'dotted', flow: 'slow' }],
      ['back', { width: 6, pattern: 'solid', flow: 'fast' }],
    ])
    const props: WorkspaceCanvasProps = { data: graph, edgeStyles, selectedId: 'shop', routing: 'orthogonal' }
    const html = await render(() => h(WorkspaceCanvas, props))
    expect(html.match(/class="ec-edge" role="button"/g)).toHaveLength(3)
    expect(html).toMatch(/data-edge-id="shop\|\|order"[^>]*data-color="#aabbcc"[^>]*data-pattern="dashed"[^>]*data-width="4"/)
    expect(html).toContain('--ec-custom-line:#aabbcc')
    expect(html).toContain('stroke-width="4" stroke-dasharray="10 7"')
    expect(html).toContain('stroke-width="2.5" stroke-dasharray="0.1 6.5" stroke-linecap="round"')
    expect(html).toContain('data-flow="slow"')
    expect(html).toContain('data-flow="fast"')
    expect(html).toContain('data-flow="off"')
    expect(html).not.toContain('class="ec-flow"')
    expect(html).not.toContain('ec-particle')
    expect(html).not.toContain('animateMotion')
    const hidden = await render(() => h(WorkspaceCanvas, { ...props, showLabels: false }))
    expect(hidden).not.toContain('class="ec-edge-label"')
    expect(hidden).toContain('class="ec-link"')
  })

  it('updates motion after mount, suppresses explicit off, and unsubscribes on unmount', async () => {
    const query = Object.assign(new EventTarget(), { matches: true })
    const unsubscribe = vi.spyOn(query, 'removeEventListener')
    vi.stubGlobal('window', { matchMedia: () => query })
    const flow = shallowRef<WorkspaceEdgeStyle['flow']>('normal')
    const { app, get } = mountCanvas(() => ({
      data, selectedId: 'shop', edgeStyles: new Map([['shop||order', { flow: flow.value }]]),
    }))
    try {
      expect(get('ec-particle')).toBeUndefined()
      query.matches = false
      query.dispatchEvent(new Event('change'))
      await nextTick()
      expect(get('ec-particle')['data-edge-id']).toBe('shop||order')
      query.matches = true
      query.dispatchEvent(new Event('change'))
      await nextTick()
      expect(get('ec-particle')).toBeUndefined()
      flow.value = 'off'
      query.matches = false
      query.dispatchEvent(new Event('change'))
      await nextTick()
      expect(get('ec-particle')).toBeUndefined()
      expect(get('ec-flow')).toBeUndefined()
      flow.value = undefined
      await nextTick()
      expect(get('ec-flow')).toBeDefined()
    } finally { app.unmount(); vi.unstubAllGlobals() }
    expect(unsubscribe).toHaveBeenCalledWith('change', expect.any(Function))
  })

  it('draws only visible members, keeps partial counts and fits stacked frame titles', async () => {
    const frames = new Map([
      ['f', { title: 'A & B', color: '#009988', members: ['shop', 'outside', 'order'] }],
      ['unknown', { title: 'Hidden', color: '#999999', members: ['other'] }],
    ])
    const html = await render(() => h(WorkspaceCanvas, { data, frames, selectedIds: ['order', 'shop'], showEdges: false }))
    expect(html).toContain('class="ec-frame" data-frame-id="f" data-count="2/3"')
    expect(html).toContain('fill="#009988" stroke="#009988" data-active="true"')
    expect(html).toContain('class="ec-frame-title" data-frame-id="f" data-count="2/3"')
    expect(html).toContain('aria-label="A &amp; B · 2/3" aria-pressed="true"')
    expect(html).not.toContain('Hidden')
    expect(html).not.toContain('class="ec-edge"')

    const nodes = Array.from({ length: 9 }, (_, i) => ({ id: 'n' + i, label: 'N' + i, layer: 'service' }))
    const graph = { ...data, nodes, relations: [] }
    const stacked = await render(() => h(WorkspaceCanvas, {
      data: graph, positions: new Map(nodes.map(n => [n.id, { x: 0, y: 0 }])),
      frames: new Map(nodes.map(n => [n.id, { title: n.id, members: [n.id], color: '#408099' }])),
    }))
    const top = Number(stacked.match(/viewBox="\S+ (\S+)/)?.[1])
    const ys = [...stacked.matchAll(/class="ec-frame-title"[^>]*transform="translate\(\S+ ([-.\d]+)\)"/g)].map(m => Number(m[1]))
    expect(new Set(ys).size).toBe(nodes.length)
    expect(Math.min(...ys) - 12).toBeGreaterThan(top)
  })

  it('activates a frame by keyboard and reports only its visible members as a detached selection', async () => {
    const onSelectionChange = vi.fn()
    const members = ['order', 'other', 'shop']
    const frames = new Map([['f', { members, title: 'Team', color: '#132151' }]])
    const { app, fire, get } = mountCanvas(() => ({ data, frames, onSelectionChange }))
    try {
      fire('ec-frame-title', 'onKeydown', { key: 'Enter', preventDefault: vi.fn() })
      expect(onSelectionChange).toHaveBeenCalledExactlyOnceWith(['order', 'shop'])
      onSelectionChange.mock.calls[0][0].length = 0
      await nextTick()
      expect(get('ec-frame')['data-active']).toBe('true')
      expect(get('ec-node')['aria-pressed']).toBe('true')
      expect(members).toEqual(['order', 'other', 'shop'])
      fire('ec-frame-title', 'onKeydown', { key: ' ', preventDefault: vi.fn() })
      expect(onSelectionChange).toHaveBeenLastCalledWith(['order', 'shop'])
    } finally { app.unmount() }
  })

  it('keeps a top-down frame title clear of the left incoming link and both nearby edge labels', async () => {
    const ids = ['order', 'cashier', 'stock', 'pay']
    const graph = {
      ...data, nodes: ids.map(id => ({ id, layer: 'service', label: id })),
      relations: [
        { id: 'status', source: 'order', target: 'pay', label: '查单' },
        { id: 'reserve', source: 'order', target: 'stock', label: '预占' },
      ],
    }
    const props: WorkspaceCanvasProps = {
      data: graph,
      positions: new Map(ids.map((id, i) => [id, { x: i % 2 * 232, y: i < 2 ? 0 : 120 }])),
      frames: new Map([['team', { members: ['stock', 'pay'], title: '核心服务', color: '#00816a' }]]),
      edgeStyles: new Map([['reserve', { flow: 'slow' }]]),
    }
    const html = await render(() => h(WorkspaceCanvas, props))
    expect(html).toMatch(/class="ec-frame-title"[^>]*transform="translate\(7 65\)"/)
    expect(html).toContain('data-edge-id="reserve" transform="translate(-24 60)"')
    expect(html).toContain('data-edge-id="status" transform="translate(116 60)"')
    const hidden = await render(() => h(WorkspaceCanvas, { ...props, showEdges: false }))
    expect(hidden).toMatch(/class="ec-frame-title"[^>]*transform="translate\(-81 65\)"/)
  })

  it('renders SVG nodes and labeled, directed edges with read-only controls by default', async () => {
    const html = await render(() => h(WorkspaceCanvas, { data, locale: 'zh-CN', selectedId: 'shop', class: 'custom' }))
    expect(html).toContain('class="ec-surface ec-vue custom"')
    expect(html).toContain('data-readonly="true"')
    expect(html).toContain('aria-label="图谱画布"')
    expect(html).toContain('商城 → 调用 → Order')
    expect(html).toContain('class="ec-arrow"')
    expect(html).toContain('class="ec-flow"')
    expect(html).toContain('class="ec-edge-label"')
    expect(html).toMatch(/data-node-id="shop"[^>]*aria-pressed="true"/)
    expect(html).not.toContain('ec-auto')
    expect(html).toContain('class="ec-card" x="-73" y="-30" width="146" height="60" rx="11"')
    expect(html).toContain('x="-60" y="-15" width="4" height="30"')
    expect(html).not.toContain('data-glyph=')
    expect(html).not.toContain('data-template=')
  })

  it('renders fixed-size styled cards, keeps label toggles and resolves automatic icons', async () => {
    const graph = { ...data, nodes: data.nodes.map(n => ({ ...n, type: 'table' })) }
    const nodeStyles = new Map<string, WorkspaceNodeStyle>([
      ['shop', { shape: 'pill', color: '#aa3322', template: 'detail', icon: 'auto' }],
      ['order', { shape: 'rect', template: 'compact', icon: 'chart' }],
    ])
    const props = { data: graph, nodeStyles, tokens: { layerColors: ['#001122'] } }
    const html = await render(() => h(WorkspaceCanvas, props))
    expect(html).toContain('--ec-tone:#aa3322')
    expect(html).toContain('--ec-tone:#001122')
    expect(html).toContain('data-color="#aa3322"')
    expect(html).toContain('data-template="detail"')
    expect(html).toContain('data-icon="auto"')
    expect(html).toContain('data-glyph="database"')
    expect(html).toContain('data-glyph="chart"')
    expect(html).toContain('width="146" height="60" rx="30"')
    expect(html).toContain('width="146" height="60" rx="2"')
    expect(html).toMatch(/class="ec-detail-id"[^>]*>shop<\/text>/)
    expect(html.match(/class="ec-layer"/g)).toHaveLength(1)
    expect(html.match(/class="ec-name"/g)).toHaveLength(2)
    const hidden = await render(() => h(WorkspaceCanvas, { ...props, showLabels: false }))
    expect(hidden).not.toContain('class="ec-layer"')
    expect(hidden).not.toContain('class="ec-detail-id"')
    expect(hidden.match(/class="ec-name"/g)).toHaveLength(2)
  })

  it('renders business status and metrics without moving the card or its named ports', async () => {
    const nodeStyles = new Map<string, WorkspaceNodeStyle>([
      ['shop', { template: 'business', shape: 'pill', icon: 'auto', statusKey: 'health', metricKey: 'p95', metricLabel: '延迟' }],
      ['order', { template: 'business' }],
    ])
    const graph = { ...named, nodes: [{ ...named.nodes[0], attrs: { health: '正常', p95: '382ms' } }, named.nodes[1]] }
    const props: WorkspaceCanvasProps = {
      data: graph, nodeStyles, positions: namedPositions, locale: 'zh-CN', readOnly: false, onConnect: vi.fn(),
    }
    const html = await render(() => h(WorkspaceCanvas, props))
    expect(html).toContain('aria-label="商城 · shop · 正常 · 延迟 382ms"')
    expect(html).toContain('<title>商城 · shop · 正常 · 延迟 382ms</title>')
    expect(html).toContain('class="ec-business" data-tone="success"')
    expect(html).toContain('class="ec-business" data-tone="neutral"')
    expect(html).toContain('<title>Order · order · — · 指标 —</title>')
    expect(html).toContain('width="146" height="60" rx="30"')
    expect(html).toMatch(/class="ec-business-title"[^>]*>商城<\/text>/)
    expect(html).toMatch(/class="ec-business-status"[^>]*>正常<\/text>/)
    expect(html).toMatch(/class="ec-business-label"[^>]*text-anchor="end">延迟<\/text>/)
    expect(html).toMatch(/class="ec-business-value"[^>]*text-anchor="end">382ms<\/text>/)
    expect(html.match(/class="ec-business-dot"/g)).toHaveLength(2)
    expect(html.match(/class="ec-glyph"/g)).toHaveLength(1)
    expect(html).toContain('data-glyph="service"')
    expect(html).not.toContain('ec-icon-bg')
    expect(html.match(/data-port-id="shop"/g)).toHaveLength(3)
    expect(html.match(/data-input-id="order"/g)).toHaveLength(3)
    const en = await render(() => h(WorkspaceCanvas, {
      ...props, locale: 'en',
      data: { ...named, nodes: [{ ...named.nodes[0], attrs: { status: 'warning', metric: '68ms' } }, named.nodes[1]] },
      nodeStyles: new Map<string, WorkspaceNodeStyle>([['shop', { template: 'business', shape: 'pill' }]]),
    }))
    expect(en).toMatch(/class="ec-business-status"[^>]*>warning<\/text>/)
    expect(en).toMatch(/class="ec-business-label"[^>]*>Metric<\/text>/)
    expect(en).toMatch(/class="ec-business-value"[^>]*>68ms<\/text>/)
    const hidden = await render(() => h(WorkspaceCanvas, { ...props, showLabels: false }))
    expect(hidden).not.toContain('class="ec-business"')
    expect(hidden.match(/class="ec-name"/g)).toHaveLength(2)
    expect(hidden).not.toContain('class="ec-layer"')
  })

  it('updates a business card when live data changes without losing its position or selection', async () => {
    const nodeStyles = new Map<string, WorkspaceNodeStyle>([['shop', { template: 'business' }]])
    const graph = shallowRef(named)
    const { app, get } = mountCanvas(() => ({
      data: graph.value, nodeStyles, positions: namedPositions, selectedId: 'shop',
    }))
    try {
      const card = get('ec-node', 'shop')
      expect(get('ec-business')['data-tone']).toBe('neutral')
      graph.value = { ...named, nodes: [{ ...named.nodes[0], attrs: { status: '维护中', metric: 0 } }, named.nodes[1]] }
      await nextTick()
      expect(get('ec-business')['data-tone']).toBe('warning')
      expect(get('ec-node', 'shop')).toBe(card)
      expect(card['aria-label']).toBe('Shop · shop · 维护中 · Metric 0')
      expect(card['aria-pressed']).toBe('true')
      expect(card.transform).toBe('translate(0 0)')
    } finally { app.unmount() }
  })

  it('shortens long business fields on the card only and keeps renderer and slot precedence', async () => {
    const label = '支付流水汇总 Settlement monitor'
    const attrs = { status: 'Waiting for confirmation', metric: '12800 requests per second' }
    const graph = { ...named, nodes: [{ ...named.nodes[0], label, attrs }, { ...named.nodes[1], attrs: { status: 'offline', metric: 0 } }] }
    const nodeStyles = new Map<string, WorkspaceNodeStyle>([
      ['shop', { template: 'business', shape: 'pill', metricLabel: '业务峰值吞吐量' }],
      ['order', { template: 'business' }],
    ])
    const props = { data: graph, nodeStyles, light: false }
    const html = await render(() => h(WorkspaceCanvas, props))
    for (const field of ['title', 'status', 'label', 'value']) {
      expect(html).toMatch(new RegExp('class="ec-business-' + field + '"[^>]*>[^<]+…</text>'))
    }
    const tip = label + ' · shop · ' + attrs.status + ' · 业务峰值吞吐量 ' + attrs.metric
    expect(html).toContain('aria-label="' + tip + '"')
    expect(html).toContain('<title>' + tip + '</title>')
    expect(html).toContain('class="ec-business" data-tone="danger"')
    expect(html).toContain('<title>Order · order · offline · Metric 0</title>')
    const nodeRenderers = new Map<string, WorkspaceNodeRenderer>([
      ['source', ({ style }) => h('text', 'custom/' + style?.template)],
    ])
    const custom = await render(() => h(WorkspaceCanvas, { ...props, nodeRenderers }, {
      node: ({ node }: WorkspaceNodeRenderProps) => h('text', 'slot/' + node.id),
    }))
    expect(custom).toContain('custom/business')
    expect(custom).toContain('slot/order')
    expect(custom).not.toContain('ec-business')
    expect(custom).not.toContain(attrs.metric)
  })

  it('supports every icon including the automatic fallback and gives custom slots precedence', async () => {
    const icons = ['app', 'service', 'database', 'people', 'chart', 'cloud', 'auto'] as const
    const nodes = icons.map(id => ({ id, label: id, type: 'custom', layer: 'service' }))
    const nodeStyles = new Map<string, WorkspaceNodeStyle>(icons.map(icon =>
      [icon, { icon, color: '#457812', template: 'card', shape: 'round' }]))
    const props = { data: { ...data, nodes, relations: [] }, nodeStyles }
    const html = await render(() => h(WorkspaceCanvas, props))
    for (const icon of icons.slice(0, -1)) expect(html).toContain('data-glyph="' + icon + '"')
    expect(html.match(/data-glyph="service"/g)).toHaveLength(2)
    const node = vi.fn((slot: WorkspaceNodeRenderProps) => h('text', slot.style?.icon))
    const slotted = await render(() => h(WorkspaceCanvas, props, { node }))
    expect(slotted).not.toContain('class="ec-glyph"')
    expect(slotted).not.toContain('class="ec-name"')
    expect(slotted).toContain('<text>auto</text>')
    expect(slotted).toContain('data-shape="round"')
    expect(node.mock.calls[0][0]).toMatchObject({ style: nodeStyles.get('app'), color: '#457812', width: 146, height: 60 })
  })

  it('supports controlled placement, a localized SVG slot and instance-level tokens', async () => {
    const props: WorkspaceCanvasProps = {
      data, locale: 'zh-CN', readOnly: false, positions: new Map([['shop', { x: 205, y: 24 }]]),
      tokens: workspaceTokens('ocean', true, { accent: '#bb7744', layerColors: ['#118866'] }),
      selectedId: 'shop', onPositions: vi.fn(),
    }
    const node = vi.fn((p: WorkspaceNodeRenderProps) => h('text', [p.name, p.layerName, p.color].join('/')))
    const html = await render(() => h(WorkspaceCanvas, props, { node }))
    expect(html).toContain('translate(205 24)')
    expect(html).toContain('商城/服务/#118866')
    expect(html).toContain('--ec-accent:#bb7744')
    expect(html).toContain('class="ec-card"')
    expect(html).not.toContain('class="ec-name"')
    expect(html).toContain('class="ec-auto"')
    expect(node.mock.calls[0][0]).toMatchObject({ width: 146, height: 60, selected: true })
    expect(props.onPositions).not.toHaveBeenCalled()
  })

  it('keeps curves as the default and opts into orthogonal links and multi-selection', async () => {
    const graph = { ...data, relations: [...data.relations, { source: 'order', target: 'shop' }] }
    const defaults = await render(() => h(WorkspaceCanvas, { data: graph }))
    expect(defaults).toContain('data-routing="curve"')
    expect(defaults).toContain('data-snap="false"')
    expect(defaults).toMatch(/class="ec-link" d="[^"]*Q/)
    const html = await render(() => h(WorkspaceCanvas, {
      data: graph, snap: true, routing: 'orthogonal', selectedIds: ['order', 'shop'],
    }))
    expect(html).toContain('data-routing="orthogonal"')
    expect(html.match(/data-node-id="[^"]+"[^>]*aria-pressed="true"/g)).toHaveLength(2)
    const links = [...html.matchAll(/class="ec-link" d="([^"]+)"/g)].map(m => m[1])
    expect(new Set(links).size).toBe(2)
    expect(links.every(d => d.includes('L') && !d.includes('Q'))).toBe(true)
  })

  it('reports only visible smart edges in order, isolates returned values and follows the current drag', async () => {
    const graph = shallowRef<StrataData>({
      ...data, nodes: [...data.nodes, { id: 'wall', label: 'Wall', layer: 'service' }],
      relations: [...data.relations, { id: 'back', source: 'order', target: 'shop' }],
    })
    const positions = new Map([['shop', { x: 0, y: 0 }], ['wall', { x: 240, y: 0 }], ['order', { x: 480, y: 0 }]])
    const routing = shallowRef<WorkspaceRouting>('smart'), showEdges = shallowRef(true)
    const { app, handle, get, fire } = mountCanvas(() => ({
      data: graph.value, routing: routing.value, showEdges: showEdges.value, positions, readOnly: false,
    }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 1, b: 0 })
    const expected = ['shop||order', 'back'].map(id => ({ id, blocked: false, obstacleIds: ['wall'] }))
    try {
      const report = handle.value!.getRoutingReport()
      expect(report).toEqual(expected)
      report[0].blocked = true
      report[0].obstacleIds.pop()
      report.pop()
      expect(handle.value!.getRoutingReport()).toEqual(expected)
      fire('ec-node', 'onPointerdown', { button: 0, pointerId: 1, clientX: 240, clientY: 0 }, 'wall')
      fire('ec-canvas', 'onPointermove', { pointerId: 1, clientX: 240, clientY: 100 })
      expect(handle.value!.getRoutingReport().map(row => row.obstacleIds)).toEqual([[], []])
      fire('ec-canvas', 'onPointercancel', { pointerId: 1 })
      expect(handle.value!.getRoutingReport()).toEqual(expected)
      for (const mode of ['curve', 'orthogonal'] as const) {
        routing.value = mode
        await nextTick()
        expect(handle.value!.getRoutingReport()).toEqual([])
      }
      routing.value = 'smart'
      showEdges.value = false
      await nextTick()
      expect(handle.value!.getRoutingReport()).toEqual([])
      showEdges.value = true
      graph.value = { ...data, nodes: [], relations: [] }
      await nextTick()
      expect(handle.value!.getRoutingReport()).toEqual([])
    } finally { app.unmount() }
  })

  it('adds localized blocked-route descriptions only to smart edges, preserving the visible label', async () => {
    const positions = new Map(data.nodes.map(n => [n.id, { x: 0, y: 0 }]))
    for (const [locale, suffix] of [['en', 'Route blocked'], ['zh-CN', '路线受阻']] as const) {
      const html = await render(() => h(WorkspaceCanvas, { data, positions, routing: 'smart', locale }))
      expect(html).toContain('data-routing="smart" data-blocked="true"')
      expect(html).toContain(' · ' + suffix + '"')
      expect(html).toContain(' · ' + suffix + '</title>')
      expect(html).toContain(locale === 'en' ? '>calls</text>' : '>调用</text>')
      const orthogonal = await render(() => h(WorkspaceCanvas, { data, positions, routing: 'orthogonal', locale }))
      expect(orthogonal).not.toContain(suffix)
    }
  })

  it('exposes alignment and distribution without mutating input or permitting read-only changes', async () => {
    const renderer = createRenderer<object, object>({
      createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
      insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
      parentNode: () => null, nextSibling: () => null,
    })
    const graph = { ...data, nodes: [...data.nodes, { id: 'pay', label: 'Pay', layer: 'service' }] }
    const positions = new Map([['shop', { x: 0, y: 0 }], ['order', { x: 197, y: 80 }], ['pay', { x: 500, y: 120 }]])
    const handle = shallowRef<WorkspaceCanvasHandle>()
    const readOnly = shallowRef(false)
    const onPositions = vi.fn()
    const app = renderer.createApp({
      render: () => h(WorkspaceCanvas, {
        ref: handle, data: graph, positions, onPositions, selectedIds: ['shop', 'order', 'pay', 'hidden'],
        readOnly: readOnly.value,
      }),
    })
    app.mount({})
    try {
      expect(handle.value?.align('top')).toBe(true)
      expect(onPositions.mock.calls[0][0].get('pay')).toEqual({ x: 500, y: 0 })
      expect(handle.value?.align('distributeX')).toBe(true)
      expect(onPositions.mock.calls[1][0].get('order')).toEqual({ x: 250, y: 80 })
      expect(positions.get('order')).toEqual({ x: 197, y: 80 })
      readOnly.value = true
      await nextTick()
      expect(handle.value?.align('bottom')).toBe(false)
      expect(onPositions).toHaveBeenCalledTimes(2)
    } finally { app.unmount() }
  })

  it('emits a single controlled move when aligning to a visible selected anchor', async () => {
    const positions = shallowRef(new Map([['shop', { x: 0, y: 0 }], ['order', { x: 260.1, y: 40.2 }]]))
    const readOnly = shallowRef(false)
    const onPositions = vi.fn()
    const { app, handle } = mountCanvas(() => ({
      data, positions: positions.value, selectedIds: ['shop', 'order', 'hidden'], readOnly: readOnly.value, onPositions,
    }))
    try {
      expect(handle.value!.align('left', 'hidden')).toBe(false)
      expect(handle.value!.align('left', 'order')).toBe(true)
      expect(positions.value.get('shop')).toEqual({ x: 0, y: 0 })
      positions.value = onPositions.mock.calls[0][0]
      expect(positions.value.get('shop')).toEqual({ x: 260.1, y: 0 })
      expect(positions.value.get('order')).toEqual({ x: 260.1, y: 40.2 })
      await nextTick()
      expect(handle.value!.align('left', 'order')).toBe(false)
      readOnly.value = true
      await nextTick()
      expect(handle.value!.align('top', 'order')).toBe(false)
      expect(onPositions).toHaveBeenCalledTimes(1)
    } finally { app.unmount() }
  })

  it('excludes locked nodes from bounds and distribution even if a distribution anchor is passed', () => {
    const graph = { ...data, nodes: ['shop', 'order', 'pay', 'report'].map(id => ({ id, layer: 'service', label: id })) }
    const positions = new Map([
      ['shop', { x: 0, y: 20 }], ['order', { x: 190, y: 80 }],
      ['pay', { x: 350, y: -200 }], ['report', { x: 570, y: 90 }],
    ])
    const onPositions = vi.fn()
    const { app, handle } = mountCanvas(() => ({
      data: graph, readOnly: false, positions, selectedIds: [...positions.keys()], lockedIds: ['pay'], onPositions,
    }))
    try {
      expect(handle.value!.align('top')).toBe(true)
      expect(onPositions.mock.calls[0][0].get('order')).toEqual({ x: 190, y: 20 })
      expect(handle.value!.align('distributeX', 'pay')).toBe(true)
      expect(onPositions.mock.calls[1][0].get('order')).toEqual({ x: 285, y: 80 })
      for (const [result] of onPositions.mock.calls) expect(result.get('pay')).toEqual(positions.get('pay'))
    } finally { app.unmount() }
  })

  it('preserves only visible locks in uncontrolled auto layout and skips fully locked edits', async () => {
    const lockedIds = shallowRef(['outside'])
    const onPositions = vi.fn()
    const { app, handle, fire } = mountCanvas(() => ({
      data, readOnly: false, selectedIds: ['shop', 'order'], lockedIds: lockedIds.value, onPositions,
    }))
    const nudge = () => fire('ec-node', 'onKeydown', { key: 'ArrowDown', preventDefault: vi.fn() }, 'shop')
    try {
      const before = handle.value!.getPositions()
      nudge()
      const shop = handle.value!.getPositions().get('shop')!
      expect(shop.y).toBe(before.get('shop')!.y + 10)
      lockedIds.value = ['shop', 'outside', 'order']
      await nextTick()
      nudge()
      expect(handle.value!.align('left', 'order')).toBe(false)
      fire('ec-auto', 'onClick')
      expect(onPositions).toHaveBeenCalledOnce()
      lockedIds.value = ['shop', 'outside', 'shop']
      await nextTick()
      fire('ec-auto', 'onClick')
      expect(onPositions).toHaveBeenLastCalledWith(new Map([['shop', shop]]))
      onPositions.mock.calls[1][0].get('shop').x = 2222
      expect(handle.value!.getPositions()).toEqual(new Map([['shop', shop], ['order', before.get('order')!]]))
      lockedIds.value = ['outside']
      await nextTick()
      fire('ec-auto', 'onClick')
      expect(onPositions).toHaveBeenLastCalledWith(null)
      expect(handle.value!.getPositions()).toEqual(before)
    } finally { app.unmount() }
  })

  it('plans visible overlaps without edits in preview or read-only mode and merges extra locks', async () => {
    const dataPositions = new Map([
      ['shop', { x: 10, y: 0 }], ['order', { x: 10, y: 0 }], ['outside', { x: 0, y: 0 }],
    ])
    const positions = shallowRef(dataPositions), readOnly = shallowRef(true)
    const onPositions = vi.fn()
    const { app, handle, get } = mountCanvas(() => ({
      data, positions: positions.value, selectedIds: ['shop'], lockedIds: ['shop'], onPositions, readOnly: readOnly.value,
    }))
    try {
      const canvas = handle.value!, before = canvas.getPositions(), viewBox = get('ec-canvas').viewBox
      const options: WorkspaceOverlapOptions = { gap: 24 }
      const plan: WorkspaceOverlapResult = canvas.resolveOverlaps(options)
      expect(plan).toMatchObject({ overlaps: 1, remaining: 0, movedIds: ['order'] })
      expect(plan.positions.size).toBe(2)
      expect(plan.positions.get('shop')).toEqual(before.get('shop'))
      const order = plan.positions.get('order')!
      expect(Math.abs(order.x - 10) >= 146 + 24 || Math.abs(order.y) >= 60 + 24).toBe(true)
      readOnly.value = false
      await nextTick()
      expect(canvas.resolveOverlaps({ ...options, preview: true })).toEqual(plan)
      expect(() => canvas.resolveOverlaps(['shop'] as never)).toThrow(TypeError)
      expect(() => canvas.resolveOverlaps({ lockedIds: 'order' as never })).toThrow(TypeError)
      expect(() => canvas.resolveOverlaps({ gap: -1 })).toThrow(RangeError)
      expect(() => canvas.resolveOverlaps({ gap: 1e12 })).toThrow(RangeError)
      for (const restriction of [{ ids: ['shop', 'outside'] }, { lockedIds: ['outside', 'order'] }]) {
        expect(canvas.resolveOverlaps(restriction)).toMatchObject({ movedIds: [], remaining: 1, positions: before })
      }
      expect(canvas.getPositions()).toEqual(before)
      expect(onPositions).not.toHaveBeenCalled()
      expect(get('ec-canvas').viewBox).toBe(viewBox)
      const result = canvas.resolveOverlaps({ ...options, ids: ['order'] })
      expect(result).toEqual(plan)
      expect(onPositions).toHaveBeenCalledExactlyOnceWith(plan.positions)
      expect(canvas.getPositions()).toEqual(before)
      result.positions.get('order')!.y = 999
      result.positions.clear()
      positions.value = onPositions.mock.calls[0][0]
      await nextTick()
      expect(canvas.getPositions()).toEqual(plan.positions)
      expect(get('ec-canvas').viewBox).toBe(viewBox)
      expect(canvas.resolveOverlaps(options).movedIds).toEqual([])
      expect(onPositions).toHaveBeenCalledOnce()
      expect(dataPositions.get('order')).toEqual({ x: 10, y: 0 })
    } finally { app.unmount() }
  })

  it('resolves the current drag once and keeps the plan, local positions and emitted values independent', () => {
    const onPositions = vi.fn()
    const { app, handle, get, fire } = mountCanvas(() => ({ data, lockedIds: ['shop'], readOnly: false, onPositions }))
    const svg = get('ec-canvas')
    svg.setPointerCapture = vi.fn()
    svg.getScreenCTM = () => ({ a: 1, b: 0 })
    try {
      const canvas = handle.value!, before = canvas.getPositions()
      const start = before.get('order')!, target = before.get('shop')!
      const end = { pointerId: 1, clientX: target.x, clientY: target.y }
      fire('ec-node', 'onPointerdown', { button: 0, pointerId: 1, clientX: start.x, clientY: start.y }, 'order')
      fire('ec-canvas', 'onPointermove', end)
      const preview = canvas.resolveOverlaps({ preview: true })
      expect(preview.movedIds).toEqual(['order'])
      expect(canvas.getPositions().get('order')).toEqual(target)
      expect(onPositions).not.toHaveBeenCalled()
      const plan = canvas.resolveOverlaps()
      expect(plan).toEqual(preview)
      fire('ec-canvas', 'onPointerup', end)
      expect(onPositions).toHaveBeenCalledExactlyOnceWith(preview.positions)
      plan.positions.get('order')!.x = 1234
      expect(onPositions.mock.calls[0][0]).toEqual(preview.positions)
      onPositions.mock.calls[0][0].get('shop').x = 999
      onPositions.mock.calls[0][0].delete('order')
      expect(canvas.getPositions()).toEqual(preview.positions)
    } finally { app.unmount() }
  })

  it('copies visible positions and fits the viewport independently from resetting the layout', async () => {
    const positions = new Map([['shop', { x: 45, y: -29 }], ['hidden', { x: 0, y: 0 }]])
    const onPositions = vi.fn()
    const { app, handle, get, fire } = mountCanvas(() => ({ data, positions, onPositions }))
    try {
      const first = handle.value!.getPositions()
      expect([...first.keys()]).toEqual(['shop', 'order'])
      expect(first.get('shop')).toEqual({ x: 45, y: -29 })
      first.get('shop')!.x = 555
      first.delete('order')
      expect(handle.value!.getPositions().size).toBe(2)
      expect(handle.value!.getPositions().get('shop')!.x).toBe(45)
      expect(positions.get('shop')!.x).toBe(45)
      const box = get('ec-canvas').viewBox
      fire('ec-zoom-in', 'onClick')
      await nextTick()
      expect(get('ec-canvas').viewBox).not.toBe(box)
      handle.value!.fit()
      await nextTick()
      expect(get('ec-canvas').viewBox).toBe(box)
      expect(onPositions).not.toHaveBeenCalled()
    } finally { app.unmount() }
  })

  it('handles node, edge and background menus once without ever changing the selection', async () => {
    const onSelect = vi.fn(), onEdge = vi.fn(), onSelectionChange = vi.fn(), onMenu = vi.fn()
    const listen = shallowRef(false)
    const { app, get, fire } = mountCanvas(() => ({
      data, onSelect, onEdge, onSelectionChange, selectedIds: ['shop'], onMenu: listen.value ? onMenu : undefined,
    }))
    const rect = () => ({ left: 5, top: 8, width: 40, height: 24 })
    const target = (dataset: Record<string, string>) => ({ dataset, getBoundingClientRect: rect })
    const currentTarget = { ...target({}), contains: () => true }
    const event = (dataset?: Record<string, string>) => ({
      currentTarget, target: { closest: () => dataset && target(dataset) },
      preventDefault: vi.fn(), stopPropagation: vi.fn(), timeStamp: 40, clientX: 100, clientY: 55,
    })
    try {
      const original = { ...event({ nodeId: 'shop' }), key: 'ContextMenu' }
      expect(get('ec-canvas').onContextmenu).toBeFalsy()
      fire('ec-canvas', 'onKeydown', original)
      expect(original.preventDefault).not.toHaveBeenCalled()
      listen.value = true
      await nextTick()
      expect(get('ec-canvas').tabindex).toBe(0)
      const mouse = event({ nodeId: '' })
      fire('ec-canvas', 'onContextmenu', mouse)
      expect(mouse.preventDefault).toHaveBeenCalledOnce()
      expect(onMenu).toHaveBeenLastCalledWith(100, 55, { node: '' })
      const keyboard = { ...event({ edgeId: 'shop||order' }), key: 'F10', shiftKey: true }
      fire('ec-canvas', 'onKeydown', keyboard)
      expect(keyboard.preventDefault).toHaveBeenCalledOnce()
      expect(onMenu).toHaveBeenLastCalledWith(25, 20, { edge: 'shop||order' })
      fire('ec-canvas', 'onKeydown', { ...keyboard, repeat: true })
      const duplicate = event({ edgeId: 'shop||order' })
      fire('ec-canvas', 'onContextmenu', duplicate)
      expect(duplicate.preventDefault).toHaveBeenCalledOnce()
      expect(onMenu).toHaveBeenCalledTimes(2)
      fire('ec-canvas', 'onKeydown', { ...event(), key: 'ContextMenu' })
      expect(onMenu).toHaveBeenLastCalledWith(25, 20, {})
      fire('ec-canvas', 'onPointerdown', { button: 2 })
      fire('ec-canvas', 'onContextmenu', event())
      expect(onMenu).toHaveBeenLastCalledWith(100, 55, {})
      expect(onMenu).toHaveBeenCalledTimes(4)
      expect(onSelect).not.toHaveBeenCalled()
      expect(onEdge).not.toHaveBeenCalled()
      expect(onSelectionChange).not.toHaveBeenCalled()
      listen.value = false
      await nextTick()
      expect(get('ec-canvas').onContextmenu).toBeFalsy()
      expect(get('ec-canvas').tabindex).toBeUndefined()
    } finally { app.unmount() }
  })

  it('guards the SVG layout before indexing oversized data and handles empty inputs', async () => {
    const big = { ...data, nodes: Array(61).fill(null) }
    expect(await render(() => h(WorkspaceCanvas, { data: big }))).toContain('60 nodes and 200 relations')
    const empty = { ...data, nodes: [], relations: [] }
    expect(await render(() => h(WorkspaceCanvas, { data: empty }))).toContain('No nodes')
    expect(await render(() => h(WorkspaceOverview, { data: empty, locale: 'zh-CN' }))).toContain('暂无节点')
  })

  it('fits one or two columns into narrow screens with room for both card borders', async () => {
    for (const [x, expected] of [[0, 365], [225, 419]]) {
      const positions = new Map([['shop', { x: 0, y: 0 }], ['order', { x, y: 120 }]])
      const html = await render(() => h(WorkspaceCanvas, { data, positions }))
      const box = html.match(/viewBox="([^"]+)"/)?.[1].split(' ').map(Number)
      expect(box?.[2]).toBe(expected)
    }
  })

  it('server-renders the overview without accessing browser APIs or emitting metrics', async () => {
    const props: WorkspaceOverviewProps = {
      data, layout: { mode: 'radial' }, light: false, tokens: { background: '#122238' }, onMetrics: vi.fn(),
    }
    const html = await render(() => h(WorkspaceOverview, props))
    expect(html).toContain('Graph overview · 2 nodes · 1 relation')
    expect(html).toContain('class="eco-canvas"')
    expect(html).toContain('class="eco-fit"')
    expect(html).toContain('data-light="false"')
    expect(html).toContain('--eco-base:#122238')
    expect(props.onMetrics).not.toHaveBeenCalled()
  })

  it('repaints the shared scene for changed token values without refitting or feeding back on equivalent rerenders', () => {
    const queue: (() => void)[] = []
    const noop = () => {}
    vi.stubGlobal('window', Object.assign(new EventTarget(), {
      requestAnimationFrame: (fn: () => void) => queue.push(fn), cancelAnimationFrame: noop,
    }))
    try {
      const canvas = Object.assign(new EventTarget(), { dataset: {}, getBoundingClientRect: () => ({ width: 600, height: 300 }) })
      const ctx = { setTransform: noop, clearRect: noop, beginPath: noop, moveTo: noop, arc: noop, fill: noop,
        stroke: noop, lineTo: noop, fillStyle: '', strokeStyle: '' } as unknown as CanvasRenderingContext2D
      const controller = attachOverview(canvas as unknown as HTMLCanvasElement, ctx, {} as HTMLOutputElement)
      const onMetrics = vi.fn()
      const update = (accent: string, color: string) => controller.update({
        data, onMetrics, showLabels: false, selectedId: 'shop', tokens: { accent, layerColors: [color] },
      })
      update('#136282', '#067165')
      queue.shift()!()
      controller.zoom(0.8)
      queue.shift()!()
      update('#136282', '#067165')
      expect(queue).toHaveLength(0)
      update('#9433cc', '#224499')
      queue.shift()!()
      expect(ctx.strokeStyle).toBe('#9433cc')
      expect(ctx.fillStyle).toBe('#224499')
      expect(onMetrics.mock.calls[2][0].zoom).toEqual(onMetrics.mock.calls[1][0].zoom)
      controller.dispose()
    } finally { vi.unstubAllGlobals() }
  })
})
