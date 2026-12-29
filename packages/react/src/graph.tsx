import { type Ref, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  attachGraph, filterWorkspace, graphText, supportsGraph, type GraphViewHandle, type GraphMode, type GraphOptions, type GraphPhase, type WorkspaceFilter,
} from '@dtjoy-graph/core/graph'
import { WorkspaceCanvas, type WorkspaceCanvasHandle, type WorkspaceCanvasProps } from './workspace.js'

export interface GraphCanvasHandle extends WorkspaceCanvasHandle, GraphViewHandle {}
export type { GraphViewSnapshot, GraphMode, GraphTransition, GraphPhase, GraphSearchOptions, WorkspaceLocation, WorkspaceFilter } from '@dtjoy-graph/core/graph'
export interface GraphCanvasProps extends Omit<WorkspaceCanvasProps,'projection'|'handleRef'>, GraphOptions {
  handleRef?: Ref<GraphCanvasHandle> | RefObject<WorkspaceCanvasHandle | null>
  /** Requests a mode change from the built-in selector or after a spatial failure. */
  onModeChange?: (mode: GraphMode) => void
}

/** Editable workspace with a lazy spatial view. Import the React workspace CSS once. */
export function GraphCanvas(props: GraphCanvasProps) {
  const { mode, transition, pathIds, spatialLayout, hideModeControls, onGraphError, onModeChange,
    className, style, handleRef, bookmarks, selectionTools, edgeTools, search, onLocate, filterable, filter:controlledFilter, onFilterChange, ...workspace } = props
  const canvas = useRef<WorkspaceCanvasHandle | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const controller = useRef<ReturnType<typeof attachGraph> | undefined>(undefined)
  const bind = useCallback((value: WorkspaceCanvasHandle | null) => {
    canvas.current = value
    const handle: GraphCanvasHandle | null = value && {
      ...value,
      editSelection: (edit, options) => root.current?.dataset.phase === '2d' ? value.editSelection(edit, options) : null,
      captureView: () => controller.current?.captureView() ?? null,
      restoreView: view => controller.current?.restoreView(view) ?? Promise.resolve(false),
    }
    if (typeof handleRef === 'function') return handleRef(handle)
    if (handleRef) handleRef.current = handle
  }, [handleRef])
  const space = useRef<HTMLDivElement>(null)
  const [local, setLocal] = useState<GraphMode>('2d')
  const [phase, setPhase] = useState<GraphPhase>('2d')
  const [failed, setFailed] = useState(false)
  const [selection, setSelection] = useState<{ ids: string[], edge?: string }>({ ids: [] })
  const controlled = props.selectedIds !== undefined || props.edgeId !== undefined
  const selectedIds = controlled ? props.selectedIds ?? [] : selection.ids
  const edgeId = controlled ? props.edgeId : selection.edge
  const text = graphText(props.locale)
  const [localFilter, setFilter] = useState<WorkspaceFilter | null>(null)
  const supported = supportsGraph(props.data)
  const filter = supported ? controlledFilter === undefined ? localFilter : controlledFilter : null
  const filterKey = JSON.stringify(filter)
  const projection = useMemo(() => filter ? filterWorkspace(props.data,filter) : undefined, [props.data,filterKey])
  const data = projection?.data ?? props.data
  const available = supportsGraph(data)
  const requested = mode ?? local
  const displayed = available ? requested : '2d'
  const editable = props.readOnly === false && phase === '2d' && requested === '2d' && !filter
  const onEdgeEdit = editable ? props.onEdgeEdit : undefined

  function choose(next: GraphMode) {
    setFailed(false)
    if (mode === undefined) setLocal(next)
    onModeChange?.(next)
  }
  function select(ids: string[]) {
    if (!controlled) setSelection({ ids })
    props.onSelect?.(ids)
  }
  function edge(id: string) {
    if (!controlled) setSelection({ ids: [], edge: id })
    props.onEdge?.(id)
  }
  const handlers = {
    choose,
    selection(ids: string[], edgeId: string | null) {
      if (edgeId === null) select(ids)
      else edge(edgeId)
    },
    reveal(ids: string[]) {
      props.onCollapsedChange?.(ids)
      return !!props.onCollapsedChange
    },
    select: (id: string) => select([id]),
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
      choose: mode => callbacks.current.choose(mode),
      selection: (ids, edgeId) => callbacks.current.selection(ids, edgeId),
      getCamera: () => canvas.current?.getCamera() ?? null,
      setCamera: camera => canvas.current?.setCamera(camera),
      reveal: ids => callbacks.current.reveal(ids),
      focus: (id,duration) => canvas.current?.focusNode(id,{duration}) ?? false,
      phase: setPhase,
      select: id => callbacks.current.select(id),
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
      mode: requested, data, source:props.data, selectedIds, edgeId, light: props.light ?? false,
      selectionTools, frames: props.view?.frames, metrics: props.metrics,
      edgeTools, edgeStyles: props.view?.edgeStyles, connectionRules: props.connectionRules, onEdgeEdit,
      editSelection: editable && props.onSelectionEdit
        ? (edit, options) => canvas.current?.editSelection(edit, options) ?? null : undefined,
      filterable, filter, onFilterChange(next) {
        if (controlledFilter === undefined) setFilter(next)
        onFilterChange?.(next)
      },
      bookmarks, collapsedIds:props.collapsedIds, search, onLocate,
      locale: props.locale, layerColors: props.tokens?.layerColors, transition, pathIds, spatialLayout,
    })
  })

  return <div ref={root} className={['dg-graph', className].filter(Boolean).join(' ')}
    style={style} data-phase={phase} data-light={!!props.light} aria-busy={phase === 'loading'}>
    {(filterable || bookmarks || selectionTools || edgeTools) && supported && <div className="dg-toolbar">
      {filterable && <div className="dg-filter" />}
      {selectionTools && <div className="dg-selection" />}
      {edgeTools && <div className="dg-edge-tools" />}
      {bookmarks && <div className="dg-bookmarks" />}
    </div>}
    <WorkspaceCanvas {...workspace} projection={projection} handleRef={bind} selectedIds={selectedIds} edgeId={edgeId} onSelect={select} onEdge={edge} onEdgeEdit={onEdgeEdit} />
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
