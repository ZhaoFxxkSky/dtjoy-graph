import { type Ref, type RefObject, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  attachGraph, workspaceEditorDisplay, workspaceEditorEvents, type WorkspaceEditor, bindGraphState, filterWorkspace, graphRequests, graphText, supportsGraph,
  type GraphInstance, type GraphPluginHost, type GraphLocalState, type GraphViewHandle, type GraphMode, type GraphOptions, type GraphPhase,
} from '@dtjoy-graph/core/graph'
import { workspaceTransition } from '@dtjoy-graph/core/workspace'
import { WorkspaceCanvas, type WorkspaceCanvasHandle, type WorkspaceCanvasProps } from './workspace.js'

export interface GraphCanvasHandle extends WorkspaceCanvasHandle, GraphViewHandle {}
export type { GraphViewSnapshot, GraphMode, GraphTransition, GraphPhase, GraphSearchOptions, WorkspaceLocation, WorkspaceFilter } from '@dtjoy-graph/core/graph'
export interface GraphCanvasProps extends Omit<WorkspaceCanvasProps,'projection'|'handleRef'>, GraphOptions {
  instance?: never
  plugins?: never
  containerDrop?: never
  workspaceEditor?: never
  commandPalette?: never
  handleRef?: Ref<GraphCanvasHandle> | RefObject<WorkspaceCanvasHandle | null>
  /** Requests a mode change from the built-in selector or after a spatial failure. */
  onModeChange?: (mode: GraphMode) => void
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

const empty = () => undefined
const idle = () => empty

/** Editable workspace with a lazy spatial view. Import the React workspace CSS once. */
export function GraphCanvas(input: GraphCanvasProps | GraphInstanceCanvasProps) {
  const editor = input.workspaceEditor
  const readView = editor?.getSnapshot ?? empty
  const view = useSyncExternalStore(editor?.subscribe ?? idle, readView, readView)
  const events = useMemo(() => editor && workspaceEditorEvents(editor, input),
    [editor, input.onPositions, input.onSelectionEdit, input.onEdgeEdit])
  const props = editor && view ? { ...input, ...workspaceEditorDisplay(view, input, false), ...events, view, lockedIds: view.lockedIds,
    readOnly: input.readOnly !== false || !editor.writable } : input
  const { instance, plugins, workspaceEditor: _editor, commandPalette, mode: _mode, transition, pathIds, spatialLayout, hideModeControls, onGraphError, onModeChange,
    className, style, handleRef, bookmarks, selectionTools, edgeTools, search, onLocate, filterable, filter: _filter, onFilterChange, ...workspace } = props
  const canvas = useRef<WorkspaceCanvasHandle | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const controller = useRef<ReturnType<typeof attachGraph> | undefined>(undefined)
  const bind = useCallback((value: WorkspaceCanvasHandle | null) => {
    canvas.current = value
    const handle: GraphCanvasHandle | null = value && {
      ...value,
      focusNode: (id, options) => controller.current?.focusNode(id, options?.duration) ?? value.focusNode(id, options),
      editSelection: (edit, options) => root.current?.dataset.phase === '2d' ? value.editSelection(edit, options) : null,
      arrangeContainer: (id, options) => root.current?.dataset.phase === '2d' ? value.arrangeContainer(id, options) : null,
      captureView: () => controller.current?.captureView() ?? null,
      restoreView: view => controller.current?.restoreView(view) ?? Promise.resolve(false),
    }
    if (typeof handleRef === 'function') return handleRef(handle)
    if (handleRef) handleRef.current = handle
  }, [handleRef])
  const space = useRef<HTMLDivElement>(null)
  const [local, setLocal] = useState<GraphLocalState>({})
  const [phase, setPhase] = useState<GraphPhase>('2d')
  const [failed, setFailed] = useState(false)
  const text = graphText(props.locale)
  const read = instance?.getSnapshot ?? empty
  const snapshot = useSyncExternalStore(instance?.subscribe ?? idle,read,read)
  const { source, supported, selectedIds, edgeId, collapsedIds, onCollapse, mode:requested, filter, request } =
    bindGraphState(props,snapshot,local,patch => setLocal(prev => ({ ...prev,...patch })), change => {
      if (change.filter !== undefined) onFilterChange?.(change.filter)
      if (change.selectedIds) props.onSelect?.(change.selectedIds)
      if (change.edgeId != null) props.onEdge?.(change.edgeId)
      if (change.mode) {
        setFailed(false)
        onModeChange?.(change.mode)
      }
    },props.onCollapsedChange)
  const filterKey = JSON.stringify(filter)
  const projection = useMemo(() => filter ? filterWorkspace(source,filter) : undefined, [source,filterKey])
  const data = projection?.data ?? source
  const available = supportsGraph(data)
  const displayed = available ? requested : '2d'
  const editable = props.readOnly === false && phase === '2d' && requested === '2d' && !filter
  const onEdgeEdit = editable && props.showEdges !== false ? props.onEdgeEdit : undefined

  function choose(mode: GraphMode) { request({mode}) }
  const handlers = {
    request,
    fail(cause: unknown) {
      choose('2d')
      setFailed(true)
      onGraphError?.(cause)
    },
  }
  const callbacks = useRef(handlers)
  useEffect(() => { callbacks.current = handlers })
  useEffect(() => {
    const graph = attachGraph(root.current!, space.current!, {
      ...graphRequests(change => callbacks.current.request(change)),
      getCamera: () => canvas.current?.getCamera() ?? null,
      setCamera: camera => canvas.current?.setCamera(camera),
      focus: (id,duration) => canvas.current?.focusNode(id,{duration}) ?? false,
      phase: setPhase,
      fail: cause => callbacks.current.fail(cause),
    })
    controller.current = graph
    return () => {
      controller.current = undefined
      graph.dispose()
    }
  }, [])
  useEffect(() => {
    controller.current?.update({
      mode: requested, data, source, selectedIds, edgeId, plugins, commandPalette, onMenu: props.onMenu,
      onGraphError, light: props.light ?? false, showEdges: props.showEdges,
      extensions: props.extensions, nodeStyles: props.view?.nodeStyles, motion: props.motion, incremental: props.incremental,
      readOnly: props.readOnly !== false || !!filter, theme: props.view?.theme, tokens: props.tokens,
      selectionTools, frames: props.view?.frames, metrics: props.metrics,
      edgeTools, edgeStyles: props.view?.edgeStyles, connectionRules: props.connectionRules, onEdgeEdit,
      editSelection: editable && props.onSelectionEdit
        ? (edit, options) => canvas.current?.editSelection(edit, options) ?? null : undefined,
      filterable, filter, onFilterChange: next => request({filter:next}),
      bookmarks, collapsedIds, search, onLocate,
      locale: props.locale, transition: workspaceTransition(props.motion, transition), pathIds, spatialLayout,
    })
  })

  return <div ref={root} className={['dg-graph', className].filter(Boolean).join(' ')}
    style={style} data-phase={phase} data-light={!!props.light} aria-busy={phase === 'loading'} tabIndex={plugins ? 0 : undefined}>
    {(filterable || bookmarks || selectionTools || edgeTools) && supported && <div className="dg-toolbar">
      {filterable && <div className="dg-filter" />}
      {selectionTools && <div className="dg-selection" />}
      {edgeTools && <div className="dg-edge-tools" />}
      {bookmarks && <div className="dg-bookmarks" />}
    </div>}
    {plugins && <div className="dg-commands" role="group" data-bar={plugins.hasToolbar?.(commandPalette)} />}
    <WorkspaceCanvas {...workspace} data={source} projection={projection} handleRef={bind}
      motion={phase === '2d' ? props.motion : false}
      selectedIds={selectedIds} edgeId={edgeId} collapsedIds={collapsedIds} onCollapsedChange={onCollapse}
      onSelect={ids => request({selectedIds:ids})} onEdge={id => request({edgeId:id})} onEdgeEdit={onEdgeEdit} />
    <div className="dg-space" ref={space} />
    {search && available && <div className="dg-search" />}
    {!hideModeControls && <div className="dg-modes" role="group" aria-label={text.group}>
      <button type="button" aria-label={text.flat} aria-pressed={displayed === '2d'} onClick={() => choose('2d')}>2D</button>
      <button type="button" aria-label={text.space} aria-pressed={displayed === '3d'} disabled={!available} onClick={() => choose('3d')}>3D</button>
    </div>}
    {!hideModeControls && phase === '3d' &&
      <button type="button" className="dg-reset" onClick={() => controller.current?.reset()}>{text.reset}</button>}
    {phase === 'loading' && <div className="dg-note" role="status">{text.loading}</div>}
    {failed && <div className="dg-note" role="alert">{text.error}
      <button type="button" aria-label={text.close} onClick={() => setFailed(false)}>×</button>
    </div>}
  </div>
}
