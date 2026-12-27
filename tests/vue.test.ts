import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { createRenderer, createSSRApp, h, isProxy, nextTick, reactive, shallowRef } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { DARK, Emitter, LIGHT, StrataError, type Strata, type StrataData, type StrataEvents, type StrataPlugin } from '@dtjoy-graph/core'
import { StrataCanvas, type StrataCanvasHandle, type StrataCanvasProps } from '../packages/vue/src'

// Use Vue's real mount, update and teardown lifecycle without needing a browser or a WebGL context.
interface Element {
  tag: string
  text: string
  parent: Element | null
  children: Element[]
  props: Record<string, unknown>
}
function element(tag: string, text = ''): Element {
  return { tag, text, parent: null, children: [], props: {} }
}
function remove(child: Element) {
  if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
  child.parent = null
}
const renderer = createRenderer<Element, Element>({
  createElement: (tag) => element(tag),
  createText: (text) => element('#text', text),
  createComment: (text) => element('#comment', text),
  insert(child, parent, anchor) {
    remove(child)
    child.parent = parent
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, child)
  },
  remove,
  patchProp(el, key, _, value) { el.props[key] = value },
  setText(el, text) { el.text = text },
  setElementText(el, text) { el.text = text },
  parentNode: (el) => el.parent,
  nextSibling: (el) => el.parent?.children[el.parent.children.indexOf(el) + 1] ?? null,
})

const data: StrataData = { version: 2, layers: [{ id: 'l', name: 'Layer' }], nodes: [{ id: 'n', label: 'Node', layer: 'l' }], relations: [] }
const plugin = { name: 'first', install: () => ({ ping: () => 'pong' }) }
const plugins = [plugin, { name: 'second', install: () => 2 }] as const

function fixture() {
  const events = new Emitter<StrataEvents>()
  const setData = vi.fn((_data: StrataData) => {
    events.emit('layers', [])
    return []
  })
  const dispose = vi.fn(() => events.emit('layers', []))
  const use = vi.fn((p: StrataPlugin<unknown>) => p.install({} as never))
  const instance = { setData, dispose, use, theme: DARK, on: events.on.bind(events) } as unknown as Strata
  return { events, instance, setData, dispose, use, create: vi.fn(() => instance) }
}

describe('Vue StrataCanvas', () => {
  it('renders the host, caller attributes and a null handle on the server without creating the engine', async () => {
    const { create } = fixture()
    const app = createSSRApp({
      render: () => h(StrataCanvas, { data, create, class: 'customer', style: { height: '600px' }, 'aria-label': 'Orders' }, {
        default: ({ strata, apis }: StrataCanvasHandle) => h('span', !strata && !apis ? 'loading' : 'ready'),
      }),
    })
    const html = await renderToString(app)
    expect(html).toContain('class="kgs-canvas customer"')
    expect(html).toContain('height:600px')
    expect(html).toContain('aria-label="Orders"')
    expect(html).toContain('class="kgs-canvas-host"')
    expect(html).toContain('<span>loading</span>')
    expect(html).not.toContain('<canvas')
    expect(create).not.toHaveBeenCalled()
  })

  it('installs plugins before loading, exposes raw instances, emits first-load events and cleans up in order', async () => {
    const f = fixture()
    const target = element('root')
    const canvas = shallowRef<StrataCanvasHandle<typeof plugins> | null>(null)
    const cleanup = vi.fn()
    const layers = vi.fn()
    const issues = vi.fn()
    const props: StrataCanvasProps<typeof plugins> = {
      data: reactive(data), plugins, create: f.create, onLayers: layers, onIssues: issues,
      onReady(strata, [first, second]) {
        expectTypeOf(first).toEqualTypeOf<{ ping: () => string }>()
        expectTypeOf(second).toEqualTypeOf<number>()
        expect(strata).toBe(f.instance)
        expect(first.ping()).toBe('pong')
        expect(second).toBe(2)
        expect(layers).toHaveBeenCalledExactlyOnceWith([])
        expect(issues).toHaveBeenCalledExactlyOnceWith([])
        return cleanup
      },
    }
    const app = renderer.createApp({
      render: () => h(StrataCanvas<typeof plugins>, { ...props, ref: canvas }, {
        default: (state: StrataCanvasHandle) => h('aside', state.strata ? 'ready' : 'initializing'),
      }),
    })
    app.mount(target)
    await nextTick()
    const handle = canvas.value!
    expect(handle.strata).toBe(f.instance)
    expect(isProxy(handle.strata)).toBe(false)
    expect(handle.apis?.[0].ping()).toBe('pong')
    expect(f.create).toHaveBeenCalledWith(target.children[0].children[1], {})
    expect(f.use).toHaveBeenCalledTimes(2)
    expect(f.use.mock.invocationCallOrder[1]).toBeLessThan(f.setData.mock.invocationCallOrder[0])
    expect(f.setData.mock.calls[0][0]).toBe(data)
    expect(target.children[0].children.find((el) => el.tag === 'aside')?.text).toBe('ready')
    app.unmount()
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenCalledBefore(f.dispose)
    expect(f.dispose).toHaveBeenCalledTimes(1)
    expect(layers).toHaveBeenCalledTimes(1)
    expect(handle.strata).toBeNull()
    expect(handle.apis).toBeNull()
    expect(canvas.value).toBeNull()
  })

  it('keeps creation options fixed, replaces listeners and updates only for a new graph reference', async () => {
    const f = fixture()
    const initial = vi.fn()
    const later = vi.fn()
    const lost = vi.fn()
    const issues = vi.fn()
    const other = vi.fn()
    const input = shallowRef<StrataCanvasProps>({ data: null, options: { locale: 'en' }, create: f.create, onFocus: initial, onIssues: issues })
    const app = renderer.createApp({ render: () => h(StrataCanvas, input.value) })
    app.mount(element('root'))
    expect(f.setData).not.toHaveBeenCalled()
    f.events.emit('focus', 'first')
    input.value = { ...input.value, create: other, plugins, options: { locale: 'zh-CN' }, data, onFocus: later, onContextLost: lost }
    await nextTick()
    f.events.emit('focus', 'second')
    f.events.emit('contextlost', null)
    expect(initial).toHaveBeenCalledExactlyOnceWith('first')
    expect(later).toHaveBeenCalledExactlyOnceWith('second')
    expect(lost).toHaveBeenCalledTimes(1)
    for (const graph of [data, undefined, data, { ...data }]) {
      input.value = { ...input.value, data: graph }
      await nextTick()
    }
    expect(f.create).toHaveBeenCalledTimes(1)
    expect(other).not.toHaveBeenCalled()
    expect(f.use).not.toHaveBeenCalled()
    expect(f.setData).toHaveBeenCalledTimes(2)
    expect(issues).toHaveBeenCalledTimes(2)
    app.unmount()
  })

  it('isolates instances, updates theme variables locally and disposes only the removed canvas', async () => {
    const left = fixture()
    const right = fixture()
    const visible = shallowRef(true)
    const target = element('root')
    const app = renderer.createApp({
      render: () => h('section', [
        visible.value && h(StrataCanvas, { key: 'left', create: left.create, data }),
        h(StrataCanvas, { key: 'right', create: right.create, data }),
      ]),
    })
    app.mount(target)
    left.events.emit('theme', LIGHT)
    await nextTick()
    const canvases = target.children[0].children
    expect(canvases[0].props.style).toMatchObject({ '--kgs-bg': LIGHT.background })
    expect(canvases[1].props.style).toEqual({})
    visible.value = false
    await nextTick()
    expect(left.dispose).toHaveBeenCalledTimes(1)
    expect(right.dispose).not.toHaveBeenCalled()
    expect(right.setData).toHaveBeenCalledTimes(1)
    app.unmount()
    expect(right.dispose).toHaveBeenCalledTimes(1)
  })

  it('localizes missing WebGL, reports the error and supports a fallback slot', async () => {
    const error = new StrataError('webgl-unavailable', 'raw error')
    for (const custom of [false, true]) {
      const onError = vi.fn()
      const onReady = vi.fn()
      const target = element('root')
      const app = renderer.createApp({
        render: () => h(StrataCanvas, {
          data, options: { locale: 'zh-CN' }, create() { throw error }, onError, onReady,
          fallback: custom ? 'prop' : undefined,
        }, custom ? { fallback: (slot: { error: Error }) => h('p', slot.error.message) } : {}),
      })
      app.mount(target)
      await nextTick()
      expect(onError).toHaveBeenCalledExactlyOnceWith(error)
      expect(onReady).not.toHaveBeenCalled()
      if (custom) expect(target.children.find((el) => el.tag === 'p')?.text).toBe('raw error')
      else {
        expect(target.children[0].props.role).toBe('alert')
        expect(target.children[0].text).toContain('拿不到 WebGL')
      }
      app.unmount()
    }
  })

  it('disposes a partially initialized engine once when a plugin throws', async () => {
    const f = fixture()
    const error = new Error('plugin')
    const onError = vi.fn()
    const target = element('root')
    f.use.mockImplementation(() => { throw error })
    const app = renderer.createApp({
      render: () => h(StrataCanvas, { create: f.create, data, plugins, onError, fallback: () => h('p', 'retry') }),
    })
    app.mount(target)
    await nextTick()
    expect(target.children[0].text).toBe('retry')
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(f.setData).not.toHaveBeenCalled()
    app.unmount()
    expect(f.dispose).toHaveBeenCalledTimes(1)
  })

  it.each(['onLayers', 'onIssues', 'onReady'])('survives immediate app teardown inside %s', async (listener) => {
    const f = fixture()
    const shown = shallowRef(false)
    const cleanup = vi.fn()
    const app = renderer.createApp({
      render: () => shown.value && h(StrataCanvas, {
        data, create: f.create,
        [listener]: () => {
          app.unmount()
          return cleanup
        },
      }),
    })
    app.mount(element('root'))
    shown.value = true
    await nextTick()
    expect(f.dispose).toHaveBeenCalledTimes(1)
    expect(cleanup).toHaveBeenCalledTimes(listener === 'onReady' ? 1 : 0)
  })

  it('reports a failed update without losing the engine or skipping a retry', async () => {
    const f = fixture()
    const dataRef = shallowRef<StrataData | null>(data)
    const onError = vi.fn()
    const app = renderer.createApp({ render: () => h(StrataCanvas, { data: dataRef.value, create: f.create, onError }) })
    app.mount(element('root'))
    const error = new Error('update')
    f.setData.mockImplementationOnce(() => { throw error })
    const next = { ...data }
    for (const graph of [next, null, next]) {
      dataRef.value = graph
      await nextTick()
    }
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(f.setData).toHaveBeenCalledTimes(3)
    expect(f.dispose).not.toHaveBeenCalled()
    app.unmount()
  })
})
