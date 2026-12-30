import {
  computed, defineComponent, h, onActivated, onBeforeUnmount, onDeactivated, onMounted, onUpdated, shallowRef, watch,
  type ComponentPublicInstance, type PropType, type PublicProps,
} from 'vue'
import {
  attachGraph, workspaceEditorDisplay, workspaceEditorEvents, type WorkspaceEditor, bindGraphState, filterWorkspace, graphRequests, graphText, supportsGraph,
  type GraphInstance, type GraphPluginHost, type GraphLocalState, type GraphViewHandle, type GraphMode, type GraphOptions, type GraphPhase, type WorkspaceFilter,
} from '@dtjoy-graph/core/graph'
import { workspaceTransition } from '@dtjoy-graph/core/workspace'
import { WorkspaceCanvas, type WorkspaceCanvasProps, type WorkspaceCanvasHandle, type WorkspaceCanvasSlots } from './workspace.js'

export interface GraphCanvasHandle extends WorkspaceCanvasHandle, GraphViewHandle {}
export type { GraphViewSnapshot, GraphMode, GraphTransition, GraphPhase, GraphSearchOptions, WorkspaceLocation, WorkspaceFilter } from '@dtjoy-graph/core/graph'
export interface GraphCanvasProps extends Omit<WorkspaceCanvasProps,'projection'>, GraphOptions {
  instance?: never
  plugins?: never
  containerDrop?: never
  workspaceEditor?: never
  commandPalette?: never
  'onUpdate:filter'?: GraphOptions['onFilterChange']
  'onUpdate:mode'?: (mode: GraphMode) => void
}

export interface GraphInstanceCanvasProps extends Omit<GraphCanvasProps, 'data' | 'instance' | 'plugins' | 'commandPalette' | 'containerDrop' | 'workspaceEditor'> {
  instance: GraphInstance
  /** Bind canvas changes and graph edits to one workspace history. */
  workspaceEditor?: WorkspaceEditor
  plugins?: GraphPluginHost
  containerDrop?: WorkspaceCanvasProps['containerDrop']
  /** Enable the command picker and Ctrl/Meta+K inside this viewer. */
  commandPalette?: boolean
  data?: never
}

/** Editable workspace with a lazy spatial view. Import the Vue workspace CSS once. */
export const GraphCanvas = defineComponent({
  name: 'GraphCanvas',
  inheritAttrs: false,
  props: {
    mode: String as PropType<GraphMode>,
    data: Object as PropType<WorkspaceCanvasProps['data']>,
    instance: Object as PropType<GraphInstance>,
    workspaceEditor: Object as PropType<WorkspaceEditor>,
    onPositions: Function as PropType<WorkspaceCanvasProps['onPositions']>,
    plugins: Object as PropType<GraphPluginHost>,
    commandPalette: Boolean,
    transition: Object as PropType<GraphOptions['transition']>,
    motion: { type: [Boolean, Object] as PropType<WorkspaceCanvasProps['motion']>, default: undefined },
    incremental: Boolean,
    moveSubtrees: Boolean,
    showContainers: Boolean,
    containerDrop: Object as PropType<WorkspaceCanvasProps['containerDrop']>,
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
    nodeStyles: Object as PropType<WorkspaceCanvasProps['nodeStyles']>,
    extensions: Object as PropType<WorkspaceCanvasProps['extensions']>,
    connectionRules: Object as PropType<WorkspaceCanvasProps['connectionRules']>,
    onEdgeEdit: Function as PropType<WorkspaceCanvasProps['onEdgeEdit']>,
    frames: Object as PropType<WorkspaceCanvasProps['frames']>,
    readOnly: { type: Boolean, default: true },
    onSelectionEdit: Function as PropType<WorkspaceCanvasProps['onSelectionEdit']>,
    filterable: Boolean,
    filter: Object as PropType<WorkspaceFilter | null>,
    edgeId: String,
    layout: Object as PropType<WorkspaceCanvasProps['layout']>,
    routing: String as PropType<WorkspaceCanvasProps['routing']>,
    light: { type: Boolean, default: undefined },
    snap: { type: Boolean, default: undefined },
    showEdges: { type: Boolean, default: undefined },
    showLabels: { type: Boolean, default: undefined },
    locale: String as PropType<WorkspaceCanvasProps['locale']>,
    tokens: Object as PropType<WorkspaceCanvasProps['tokens']>,
  },
  emits: ['update:mode', 'update:filter', 'filterChange', 'select', 'selectionChange', 'edge', 'graphError', 'locate'],
  setup(props, { attrs, emit, expose, slots }) {
    const root = shallowRef<HTMLElement>()
    const space = shallowRef<HTMLElement>()
    const canvas = shallowRef<WorkspaceCanvasHandle>()
    const local = shallowRef<GraphLocalState>({})
    const phase = shallowRef<GraphPhase>('2d')
    const failed = shallowRef(false)
    const snapshot = shallowRef(props.instance?.getSnapshot())
    const view = shallowRef(props.workspaceEditor?.getSnapshot())
    watch(() => props.workspaceEditor, (editor, _, cleanup) => {
      const sync = () => { view.value = editor?.getSnapshot() }
      sync()
      if (editor) cleanup(editor.subscribe(sync))
    }, { immediate: true, flush: 'sync' })
    const events = computed(() => props.workspaceEditor ? workspaceEditorEvents(props.workspaceEditor, props) : props)
    const display = computed(() => workspaceEditorDisplay(view.value, props, true))
    const styles = computed(() => view.value ?? props)
    const readOnly = computed(() => props.readOnly || (!!snapshot.value && props.workspaceEditor?.writable === false))
    let controller: ReturnType<typeof attachGraph> | undefined
    let unsubscribe: (() => void) | undefined
    function connect() {
      unsubscribe?.()
      const instance = props.instance
      snapshot.value = instance?.getSnapshot()
      unsubscribe = controller ? instance?.subscribe(event => { snapshot.value = event.current }) : undefined
    }
    watch(() => props.instance,connect,{flush:'sync'})
    const binding = computed(() => bindGraphState(props,snapshot.value,local.value,
      patch => { local.value = { ...local.value,...patch } }, change => {
        if (change.filter !== undefined) {
          emit('update:filter',change.filter)
          emit('filterChange',change.filter)
        }
        if (change.selectedIds) emit('selectionChange',change.selectedIds)
        if (change.edgeId != null) emit('edge',change.edgeId)
        if (change.mode) {
          failed.value = false
          emit('update:mode',change.mode)
        }
      },props['onUpdate:collapsedIds']))
    const source = computed(() => binding.value.source)
    const filter = computed(() => binding.value.filter)
    const projection = computed(() => filter.value ? filterWorkspace(source.value,filter.value) : undefined)
    const data = computed(() => projection.value?.data ?? source.value)
    const available = computed(() => supportsGraph(data.value))
    const requested = computed(() => binding.value.mode)
    const displayed = computed(() => available.value ? requested.value : '2d')
    const editable = computed(() => !readOnly.value && phase.value === '2d' && requested.value === '2d' && !filter.value)
    const onEdgeEdit = computed(() => editable.value && display.value.showEdges ? events.value.onEdgeEdit : undefined)
    function choose(mode: GraphMode) { binding.value.request({mode}) }
    function select(ids: string[]) { binding.value.request({selectedIds:ids}) }
    function edge(id: string) {
      emit('selectionChange',[])
      binding.value.request({edgeId:id})
    }
    function update() {
      controller?.update({
        mode: requested.value, data:data.value, source:source.value, selectedIds:binding.value.selectedIds, edgeId:binding.value.edgeId,
        plugins: props.plugins, commandPalette: props.commandPalette, onMenu: attrs.onMenu as WorkspaceCanvasProps['onMenu'],
        onGraphError: error => emit('graphError', error),
        selectionTools: props.selectionTools, frames: styles.value.frames, metrics:props.metrics,
        edgeTools: props.edgeTools, edgeStyles: styles.value.edgeStyles, connectionRules: props.connectionRules, onEdgeEdit: onEdgeEdit.value,
        editSelection: editable.value && events.value.onSelectionEdit
          ? (edit, options) => canvas.value?.editSelection(edit, options) ?? null : undefined,
        filterable:props.filterable, filter:filter.value, onFilterChange: next => binding.value.request({filter:next}),
        bookmarks:props.bookmarks, collapsedIds:binding.value.collapsedIds, search:props.search, onLocate:result => emit('locate',result),
        light: display.value.light, locale: props.locale, theme: view.value?.theme, tokens: display.value.tokens,
        motion: props.motion, incremental: props.incremental,
        readOnly: readOnly.value || !!filter.value, extensions: props.extensions, nodeStyles: styles.value.nodeStyles,
        transition: workspaceTransition(props.motion, props.transition), pathIds: props.pathIds, spatialLayout: props.spatialLayout, showEdges: display.value.showEdges,
      })
    }
    function mount() {
      if (controller) return
      controller = attachGraph(root.value!, space.value!, {
        ...graphRequests(change => binding.value.request(change),id => emit('select',id)),
        getCamera: () => canvas.value?.getCamera() ?? null,
        setCamera: camera => canvas.value?.setCamera(camera),
        focus: (id,duration) => canvas.value?.focusNode(id,{duration}) ?? false,
        phase: value => { phase.value = value },
        fail(cause) {
          choose('2d')
          failed.value = true
          emit('graphError', cause)
        },
      })
      connect()
      update()
    }
    function unmount() {
      unsubscribe?.()
      unsubscribe = undefined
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
      arrangeContainer: (id, options) => phase.value === '2d' ? canvas.value?.arrangeContainer(id, options) ?? null : null,
      captureView: () => controller?.captureView() ?? null,
      restoreView: view => controller?.restoreView(view) ?? Promise.resolve(false),
      getCamera: () => canvas.value!.getCamera(),
      setCamera: camera => canvas.value!.setCamera(camera),
      getPositions: () => canvas.value!.getPositions(),
      getRoutingReport: () => canvas.value!.getRoutingReport(),
      fit: () => canvas.value!.fit(),
      zoom: factor => canvas.value!.zoom(factor),
      focusNode: (id,options) => controller?.focusNode(id, options?.duration) ?? canvas.value!.focusNode(id,options),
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
        tabindex: props.plugins ? 0 : undefined,
        'data-light': String(display.value.light), 'aria-busy': phase.value === 'loading' }, [
        (props.filterable || props.bookmarks || props.selectionTools || props.edgeTools) && binding.value.supported && h('div', { class: 'dg-toolbar' }, [
          props.filterable && h('div', { class: 'dg-filter' }),
          props.selectionTools && h('div', { class: 'dg-selection' }),
          props.edgeTools && h('div', { class: 'dg-edge-tools' }),
          props.bookmarks && h('div', { class: 'dg-bookmarks' }),
        ]),
        props.plugins && h('div', {
          class: 'dg-commands', role: 'group', 'data-bar': props.plugins.hasToolbar?.(props.commandPalette),
        }),
        h(WorkspaceCanvas, {
          ...workspace, ...display.value, ref: canvas, data: source.value, projection:projection.value, locale: props.locale,
          ...(view.value && { positions: view.value.positions, lockedIds: view.value.lockedIds }),
          onPositions: events.value.onPositions,
          frames: styles.value.frames, metrics:props.metrics, readOnly: readOnly.value, onSelectionEdit: events.value.onSelectionEdit,
          motion: phase.value === '2d' ? props.motion : false, incremental: props.incremental,
          moveSubtrees: props.moveSubtrees, showContainers: props.showContainers,
          containerDrop: props.containerDrop,
          extensions: props.extensions, nodeStyles: styles.value.nodeStyles,
          edgeStyles: styles.value.edgeStyles, connectionRules: props.connectionRules, onEdgeEdit: onEdgeEdit.value,
          'onUpdate:collapsedIds':binding.value.onCollapse,
          selectedIds:binding.value.selectedIds, edgeId:binding.value.edgeId, collapsedIds:binding.value.collapsedIds, onSelectionChange: select,
          onSelect: (id: string) => emit('select', id), graphEdge: edge,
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
}) as unknown as new () => ComponentPublicInstance<(GraphCanvasProps | GraphInstanceCanvasProps) & PublicProps> & GraphCanvasHandle & {
  $slots: WorkspaceCanvasSlots
}
