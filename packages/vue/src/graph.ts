import {
  computed, defineComponent, h, onActivated, onBeforeUnmount, onDeactivated, onMounted, onUpdated, shallowRef,
  type ComponentPublicInstance, type PropType, type PublicProps,
} from 'vue'
import {
  attachGraph, filterWorkspace, graphText, supportsGraph, type GraphViewHandle, type GraphMode, type GraphOptions, type GraphPhase, type WorkspaceFilter,
} from '@dtjoy-graph/core/graph'
import { WorkspaceCanvas, type WorkspaceCanvasProps, type WorkspaceCanvasHandle, type WorkspaceCanvasSlots } from './workspace.js'

export interface GraphCanvasHandle extends WorkspaceCanvasHandle, GraphViewHandle {}
export type { GraphViewSnapshot, GraphMode, GraphTransition, GraphPhase, GraphSearchOptions, WorkspaceLocation, WorkspaceFilter } from '@dtjoy-graph/core/graph'
export interface GraphCanvasProps extends Omit<WorkspaceCanvasProps,'projection'>, GraphOptions {
  'onUpdate:filter'?: GraphOptions['onFilterChange']
  'onUpdate:mode'?: (mode: GraphMode) => void
}

/** Editable workspace with a lazy spatial view. Import the Vue workspace CSS once. */
export const GraphCanvas = defineComponent({
  name: 'GraphCanvas',
  inheritAttrs: false,
  props: {
    mode: String as PropType<GraphMode>,
    data: { type: Object as PropType<WorkspaceCanvasProps['data']>, required: true },
    transition: Object as PropType<GraphOptions['transition']>,
    pathIds: Array as PropType<readonly string[]>,
    spatialLayout: Function as PropType<GraphOptions['spatialLayout']>,
    hideModeControls: Boolean,
    selectedId: String,
    selectedIds: Array as PropType<readonly string[]>,
    collapsedIds: Array as PropType<readonly string[]>,
    'onUpdate:collapsedIds': Function as PropType<(ids:string[]) => void>,
    search: [Boolean,Object] as PropType<GraphOptions['search']>,
    bookmarks: [Boolean, Object] as PropType<GraphOptions['bookmarks']>,
    selectionTools: Boolean,
    metrics: Object as PropType<WorkspaceCanvasProps['metrics']>,
    edgeTools: Boolean,
    edgeStyles: Object as PropType<WorkspaceCanvasProps['edgeStyles']>,
    connectionRules: Object as PropType<WorkspaceCanvasProps['connectionRules']>,
    onEdgeEdit: Function as PropType<WorkspaceCanvasProps['onEdgeEdit']>,
    frames: Object as PropType<WorkspaceCanvasProps['frames']>,
    readOnly: { type: Boolean, default: true },
    onSelectionEdit: Function as PropType<WorkspaceCanvasProps['onSelectionEdit']>,
    filterable: Boolean,
    filter: Object as PropType<WorkspaceFilter | null>,
    edgeId: String,
    light: { type: Boolean, default: true },
    showEdges: { type: Boolean, default: true },
    locale: String as PropType<WorkspaceCanvasProps['locale']>,
    tokens: Object as PropType<WorkspaceCanvasProps['tokens']>,
  },
  emits: ['update:mode', 'update:filter', 'filterChange', 'select', 'selectionChange', 'edge', 'graphError', 'locate'],
  setup(props, { attrs, emit, expose, slots }) {
    const root = shallowRef<HTMLElement>()
    const space = shallowRef<HTMLElement>()
    const canvas = shallowRef<WorkspaceCanvasHandle>()
    const local = shallowRef<GraphMode>('2d')
    const phase = shallowRef<GraphPhase>('2d')
    const failed = shallowRef(false)
    const localFilter = shallowRef<WorkspaceFilter | null>(null)
    const supported = computed(() => supportsGraph(props.data))
    const filter = computed(() => supported.value
      ? props.filter === undefined ? localFilter.value : props.filter : null)
    const projection = computed(() => filter.value ? filterWorkspace(props.data,filter.value) : undefined)
    const data = computed(() => projection.value?.data ?? props.data)
    const available = computed(() => supportsGraph(data.value))
    const requested = computed(() => props.mode ?? local.value)
    const displayed = computed(() => available.value ? requested.value : '2d')
    const editable = computed(() => !props.readOnly && phase.value === '2d' && requested.value === '2d' && !filter.value)
    const onEdgeEdit = computed(() => editable.value && props.showEdges ? props.onEdgeEdit : undefined)
    const controlled = computed(() => props.selectedIds !== undefined || props.selectedId !== undefined || props.edgeId !== undefined)
    const selection = shallowRef<{ ids: string[]; edge?: string }>({ ids: [] })
    const ids = computed(() => controlled.value
      ? props.selectedIds ?? (props.selectedId === undefined ? [] : [props.selectedId])
      : selection.value.ids)
    const edgeId = computed(() => controlled.value ? props.edgeId : selection.value.edge)
    let controller: ReturnType<typeof attachGraph> | undefined

    function choose(mode: GraphMode) {
      failed.value = false
      if (props.mode === undefined) local.value = mode
      emit('update:mode', mode)
    }
    function select(next: string[]) {
      if (!controlled.value) selection.value = { ids: next }
      emit('selectionChange', next)
    }
    function edge(id: string) {
      if (!controlled.value) selection.value = { ids: [], edge: id }
      emit('edge', id)
    }
    function update() {
      controller?.update({
        mode: requested.value, data:data.value, source:props.data, selectedIds: ids.value, edgeId: edgeId.value,
        selectionTools: props.selectionTools, frames: props.frames, metrics:props.metrics,
        edgeTools: props.edgeTools, edgeStyles: props.edgeStyles, connectionRules: props.connectionRules, onEdgeEdit: onEdgeEdit.value,
        editSelection: editable.value && props.onSelectionEdit
          ? (edit, options) => canvas.value?.editSelection(edit, options) ?? null : undefined,
        filterable:props.filterable, filter:filter.value, onFilterChange(next) {
          if (props.filter === undefined) localFilter.value = next
          emit('update:filter',next)
          emit('filterChange',next)
        },
        bookmarks:props.bookmarks, collapsedIds:props.collapsedIds, search:props.search, onLocate:result => emit('locate',result),
        light: props.light, locale: props.locale, layerColors: props.tokens?.layerColors,
        transition: props.transition, pathIds: props.pathIds, spatialLayout: props.spatialLayout, showEdges: props.showEdges,
      })
    }
    function mount() {
      if (controller) return
      controller = attachGraph(root.value!, space.value!, {
        choose,
        selection(next, edgeId) {
          if (edgeId !== null) return edge(edgeId)
          select(next)
          if (next.length === 1) emit('select', next[0])
        },
        getCamera: () => canvas.value?.getCamera() ?? null,
        setCamera: camera => canvas.value?.setCamera(camera),
        focus: (id,duration) => canvas.value?.focusNode(id,{duration}) ?? false,
        reveal(ids) {
          const change = props['onUpdate:collapsedIds']
          change?.(ids)
          return !!change
        },
        phase: value => { phase.value = value },
        select(id) {
          select([id])
          emit('select', id)
        },
        fail(cause) {
          choose('2d')
          failed.value = true
          emit('graphError', cause)
        },
      })
      update()
    }
    function unmount() {
      controller?.dispose()
      controller = undefined
    }
    onMounted(mount)
    onUpdated(update)
    onActivated(mount)
    onDeactivated(unmount)
    onBeforeUnmount(unmount)
    expose({
      editSelection: (edit, options) => phase.value === '2d' ? canvas.value?.editSelection(edit, options) ?? null : null,
      captureView: () => controller?.captureView() ?? null,
      restoreView: view => controller?.restoreView(view) ?? Promise.resolve(false),
      getCamera: () => canvas.value!.getCamera(),
      setCamera: camera => canvas.value!.setCamera(camera),
      getPositions: () => canvas.value!.getPositions(),
      getRoutingReport: () => canvas.value!.getRoutingReport(),
      fit: () => canvas.value!.fit(),
      zoom: factor => canvas.value!.zoom(factor),
      focusNode: (id,options) => canvas.value!.focusNode(id,options),
      align: (command, anchor) => canvas.value!.align(command, anchor),
      resolveOverlaps: options => canvas.value!.resolveOverlaps(options),
    } satisfies GraphCanvasHandle)

    return () => {
      const { class: cls, style, ...workspace } = attrs
      const text = graphText(props.locale)
      const button = (mode: GraphMode, label: string) => h('button', {
        type: 'button', 'aria-label': label, 'aria-pressed': displayed.value === mode,
        disabled: mode === '3d' && !available.value, onClick: () => choose(mode),
      }, mode.toUpperCase())
      return h('div', { ref: root, class: ['dg-graph', cls], style, 'data-phase': phase.value,
        'data-light': String(props.light), 'aria-busy': phase.value === 'loading' }, [
        (props.filterable || props.bookmarks || props.selectionTools || props.edgeTools) && supported.value && h('div', { class: 'dg-toolbar' }, [
          props.filterable && h('div', { class: 'dg-filter' }),
          props.selectionTools && h('div', { class: 'dg-selection' }),
          props.edgeTools && h('div', { class: 'dg-edge-tools' }),
          props.bookmarks && h('div', { class: 'dg-bookmarks' }),
        ]),
        h(WorkspaceCanvas, {
          ...workspace, ref: canvas, data: props.data, projection:projection.value, light: props.light, locale: props.locale, tokens: props.tokens,
          frames: props.frames, metrics:props.metrics, readOnly: props.readOnly, onSelectionEdit: props.onSelectionEdit,
          edgeStyles: props.edgeStyles, connectionRules: props.connectionRules, onEdgeEdit: onEdgeEdit.value,
          'onUpdate:collapsedIds':props['onUpdate:collapsedIds'],
          selectedIds: ids.value, edgeId: edgeId.value, collapsedIds:props.collapsedIds, showEdges: props.showEdges, onSelectionChange: select,
          onSelect: (id: string) => emit('select', id), onEdge: edge,
        }, slots),
        h('div', { ref: space, class: 'dg-space' }),
        props.search && available.value && h('div', {class:'dg-search'}),
        !props.hideModeControls && h('div', { class: 'dg-modes', role: 'group', 'aria-label': text.group }, [
          button('2d', text.flat), button('3d', text.space),
        ]),
        !props.hideModeControls && phase.value === '3d' &&
          h('button', { type: 'button', class: 'dg-reset', onClick: () => controller?.reset() }, text.reset),
        phase.value === 'loading' && h('div', { class: 'dg-note', role: 'status' }, text.loading),
        failed.value && h('div', { class: 'dg-note', role: 'alert' }, [
          text.error, h('button', { type: 'button', 'aria-label': text.close, onClick: () => { failed.value = false } }, '×'),
        ]),
      ])
    }
  },
}) as unknown as new () => ComponentPublicInstance<GraphCanvasProps & PublicProps> & GraphCanvasHandle & {
  $slots: WorkspaceCanvasSlots
}
