import {
  defineComponent, h, mergeProps, onBeforeUnmount, onMounted, shallowRef, toRaw, watch,
  type ComponentPublicInstance, type PublicProps, type VNode, type VNodeChild,
} from 'vue'
import {
  Strata, DEFAULT_LOCALE, message, StrataError, type StrataOptions, type StrataPlugin, type DataIssue,
  type StrataData,
} from '@dtjoy-graph/core'
import {
  EVENT_PROPS, mountStrata, textFor, themeVars, zeroHeightWarning,
  type PluginApis, type StrataEventProps, type StrataFactory,
} from '@dtjoy-graph/core/bindings'

export type { PluginApis, StrataEventProps, StrataFactory } from '@dtjoy-graph/core/bindings'

type Plugins = readonly StrataPlugin<unknown>[]

/** Public instance exposed by the template ref and passed to the default slot. */
export interface StrataCanvasHandle<P extends Plugins = Plugins> {
  /** The unproxied engine, or null before successful creation and after disposal. */
  readonly strata: Strata | null
  /** Plugin APIs in installation order, available when the engine is ready. */
  readonly apis: PluginApis<P> | null
}

/** Props and listeners of the Vue 3 canvas. Use a new key to change creation options. */
export interface StrataCanvasProps<P extends Plugins = Plugins> extends StrataEventProps {
  /** Replace the graph object to update it. Null and undefined leave the last graph in place. */
  data: StrataData | null | undefined
  /** Read once on mount. */
  options?: StrataOptions
  /** Installed in order before the first graph is loaded. */
  plugins?: P
  /** Called once after creation. An optional returned cleanup runs before disposal. */
  onReady?: (strata: Strata, apis: PluginApis<P>) => void | (() => void)
  /** Validation issues for each graph supplied to the engine, including an empty list on success. */
  onIssues?: (issues: DataIssue[]) => void
  /** Creation failed or a later synchronous data update threw. */
  onError?: (error: unknown) => void
  /** Creation failure content. The fallback slot takes precedence. */
  fallback?: VNodeChild | ((error: unknown) => VNodeChild)
  /** Overrides the default Strata constructor. Read once on mount. */
  create?: StrataFactory
}

type CanvasComponent = new <P extends Plugins = Plugins>() => ComponentPublicInstance<StrataCanvasProps<P> & PublicProps> & StrataCanvasHandle<P> & {
  $slots: {
    default?: (canvas: StrataCanvasHandle<P>) => VNode[]
    fallback?: (failure: { error: unknown }) => VNode[]
  }
}

const canvasCss = ':where(.kgs-canvas){position:relative;width:100%;height:100%;min-height:320px}'
const createEngine: StrataFactory = (host, options) => new Strata(host, options)
const dev = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV
// Preserve Vue's camelCase event names (e.g. @context-lost) even when the engine event is lowercase.
const events = Object.keys(EVENT_PROPS).map((prop) => [prop, prop[2].toLowerCase() + prop.slice(3)] as const)

/** A Vue 3 canvas with one engine per mount. Server rendering creates only the host and slot content. */
export const StrataCanvas = defineComponent({
  name: 'StrataCanvas',
  inheritAttrs: false,
  props: ['data', 'options', 'plugins', 'create', 'fallback', 'onReady'],
  emits: ['issues', 'error', ...events.map(([, name]) => name)],
  setup(props: Readonly<StrataCanvasProps>, { attrs, slots, expose, emit }) {
    const host = shallowRef<HTMLElement | null>(null)
    const failure = shallowRef<{ error: unknown } | null>(null)
    const engine = shallowRef<Strata | null>(null)
    const apis = shallowRef<unknown[] | null>(null)
    const theme = shallowRef<Strata['theme'] | null>(null)
    let applied: StrataData | null | undefined
    let cleanup: void | (() => void)
    let offEvents: (() => void) | undefined
    let stopped = false

    const handle: StrataCanvasHandle = {
      get strata() { return engine.value },
      get apis() { return apis.value },
    }
    expose(handle)

    onMounted(() => {
      const callbacks: StrataEventProps = Object.fromEntries(events.map(([prop, name]) => [
        prop, (value: unknown) => emit(name, value),
      ]))
      callbacks.onTheme = (value) => {
        theme.value = value
        emit('theme', value)
      }
      applied = toRaw(props.data)
      const result = mountStrata(host.value!, props.create ?? createEngine, toRaw(props.options) ?? {},
        toRaw(props.plugins) ?? [], applied, () => callbacks)
      // A first-load listener may synchronously unmount the app before mountStrata returns.
      if (stopped) {
        if (result.ok) {
          result.offEvents?.()
          result.strata.dispose()
        }
        return
      }
      if (!result.ok) {
        failure.value = { error: result.error }
        emit('error', result.error)
        return
      }
      offEvents = result.offEvents
      engine.value = result.strata
      apis.value = result.apis
      theme.value = result.strata.theme
      if (dev && host.value?.clientHeight === 0) {
        console.warn(zeroHeightWarning(0, textFor(result.strata)))
      }
      if (result.issues) emit('issues', result.issues)
      if (stopped) return
      cleanup = props.onReady?.(result.strata, result.apis)
      if (stopped && typeof cleanup === 'function') cleanup()
    })

    watch(() => toRaw(props.data), (data) => {
      if (!engine.value || !data || data === applied) return
      let issues: DataIssue[]
      try {
        issues = engine.value.setData(data)
      } catch (error) {
        emit('error', error)
        return
      }
      applied = data
      emit('issues', issues)
    }, { flush: 'post' })

    onBeforeUnmount(() => {
      stopped = true
      try {
        if (typeof cleanup === 'function') cleanup()
      } finally {
        offEvents?.()
        engine.value?.dispose()
        engine.value = null
        apis.value = null
      }
    })

    return () => {
      if (failure.value) {
        if (slots.fallback) return slots.fallback(failure.value)
        const { error } = failure.value
        if (typeof props.fallback === 'function') return props.fallback(error)
        if (props.fallback !== undefined) return props.fallback
        const key = error instanceof StrataError && error.code === 'webgl-unavailable' ? 'error.webgl-unavailable' : 'error.canvas-initialization'
        return h('div', { class: 'kgs-fallback', role: 'alert' }, message(props.options?.locale ?? DEFAULT_LOCALE, key))
      }
      return h('div', mergeProps({ class: 'kgs-canvas', style: themeVars(theme.value) }, attrs), [
        h('style', canvasCss),
        h('div', { ref: host, class: 'kgs-canvas-host', style: { position: 'absolute', inset: 0 } }),
        slots.default?.(handle),
      ])
    }
  },
}) as unknown as CanvasComponent
