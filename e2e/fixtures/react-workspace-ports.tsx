import { StrictMode, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  WorkspaceCanvas, type WorkspaceCanvasHandle, type WorkspaceCanvasProps, type WorkspaceConnectionRules, type WorkspaceNodeRenderer,
} from '@dtjoy-graph/react/workspace'
import '@dtjoy-graph/react/workspace.css'

const data: WorkspaceCanvasProps['data'] = {
  version: 2, layers: [{ id: 'api', name: 'API' }],
  nodes: ['a', 'b', 'c'].map(id => ({ id, layer: 'api', label: id.toUpperCase() })),
  relations: [{ id: 'calls', source: 'a', target: 'b' }],
}
const params = new URLSearchParams(location.search)
const named = params.has('named')
const locks = params.has('locks')
const smart = params.has('smart')
const namedData: WorkspaceCanvasProps['data'] = {
  ...data,
  nodes: [
    { ...data.nodes[0], type: 'decision', ports: { outputs: ['yes', 'hold', 'no'] } },
    { ...data.nodes[1], type: 'service', ports: { inputs: ['open', 'queue', 'stop'] } },
    data.nodes[2],
  ],
}
const nodeRenderers = new Map<string, WorkspaceNodeRenderer>([
  ['decision', ({ name }) => <text data-decision={name}>Decision {name}</text>],
])
const strict: WorkspaceConnectionRules = {
  allowSelf: false, allowParallel: false, acyclic: true,
  checks: [({ ports }) => ports.sourcePort === 'no' && ports.targetPort === 'open' ? 'Blocked route' : undefined],
}
const custom: WorkspaceConnectionRules = {
  locale: 'en', allowSelf: false,
  checks: [({ source, target, locale }) => target.id === 'c' ? [locale, source.id, target.id].join('/') : undefined],
}
const frame = new Map([['pair', { title: 'Pair', color: '#2573aa', members: ['a', 'b'] }]])
const smartPositions = new Map([
  ['a', { x: 0, y: 0 }], ['c', { x: 240, y: 0 }], ['b', { x: 480, y: 0 }],
])
const edgeStyles = new Map([['calls', { pattern: 'dashed', flow: 'fast' } as const]])

function Fixture() {
  const canvas = useRef<WorkspaceCanvasHandle>(null)
  const [graph, setGraph] = useState(named ? namedData : data)
  const [readOnly, setReadOnly] = useState(false)
  const [rules, setRules] = useState<WorkspaceConnectionRules | undefined>(strict)
  const [events, setEvents] = useState<string[]>([])
  const [resolution, setResolution] = useState('')
  const [measured, setMeasured] = useState('')
  const [routing, setRouting] = useState<WorkspaceCanvasProps['routing']>(smart ? 'smart' : undefined)
  const [report, setReport] = useState('')
  const [lockedIds, setLockedIds] = useState<string[]>()
  const [positions, setPositions] = useState(smart ? smartPositions : new Map([
    ['a', { x: -35, y: -15 }], ['b', { x: 232, y: 30 }], ['c', { x: 480, y: 180 }],
  ]))
  const record = (value: string) => setEvents(list => [...list, value])
  function inspectRoutes() {
    const rows = canvas.current!.getRoutingReport()
    for (const row of rows) {
      row.blocked = !row.blocked
      row.obstacleIds.push('mutated')
    }
    rows.length = 0
    setReport(JSON.stringify(canvas.current!.getRoutingReport()))
  }
  function resolve(options?: Parameters<WorkspaceCanvasHandle['resolveOverlaps']>[0]) {
    try {
      setMeasured(JSON.stringify(Object.fromEntries(canvas.current!.getPositions())))
      const result = canvas.current!.resolveOverlaps(options)
      setResolution(JSON.stringify({ ...result, positions: Object.fromEntries(result.positions) }))
      // A caller can edit or discard the returned plan without changing the canvas or the positions callback.
      for (const point of result.positions.values()) point.x = 999
      result.positions.clear()
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      setResolution(error.name)
    }
  }
  return <>
    <button onClick={() => setRules(undefined)}>Default</button>
    <button onClick={() => setRules({ allowSelf: true })}>Free</button>
    <button onClick={() => setRules(strict)}>Strict</button>
    <button onClick={() => setRules(custom)}>Custom</button>
    <button onClick={() => setReadOnly(value => !value)}>Read only</button>
    {['a', 'c'].map(id => <button key={id} onClick={() => record('align-' + canvas.current?.align('top', id))}>
      Top to {id}
    </button>)}
    {smart && <>
      {(['smart', 'curve', 'orthogonal'] as const).map(mode =>
        <button key={mode} onClick={() => setRouting(mode)}>{mode}</button>)}
      <button onClick={inspectRoutes}>Report</button>
      <button onClick={() => setGraph({ ...graph, relations: [] })}>Hide edges</button>
      <output id="routes" hidden>{report}</output>
    </>}
    {(smart || locks) && <button onClick={() => setPositions(new Map(graph.nodes.map(n => [n.id, { x: 0, y: 0 }])))}>Stack</button>}
    {locks && <>
      <button onClick={() => setLockedIds(['a', 'b', 'c'])}>Lock all</button>
      <button onClick={() => setLockedIds([])}>Unlock</button>
      <button onClick={() => record('align-' + canvas.current?.align('top'))}>Top</button>
      <button onClick={() => record('space-' + canvas.current?.align('distributeX', 'a'))}>Space</button>
      <button onClick={() => record('nudge-' + canvas.current?.nudge(10, 5))}>Nudge</button>
      <button onClick={() => resolve({ ids: ['b'], gap: 24, preview: true })}>Preview B</button>
      <button onClick={() => resolve({ lockedIds: ['c'], gap: 24 })}>Keep C</button>
      <button onClick={() => resolve({ gap: 100_001 })}>Huge gap</button>
      <button onClick={() => resolve()}>Resolve</button>
      <output id="measured" hidden>{measured}</output>
      <output id="resolution" hidden>{resolution}</output>
      <output id="positions">{JSON.stringify(Object.fromEntries(positions))}</output>
    </>}
    <output id="events">{events.join(' ')}</output>
    <WorkspaceCanvas data={graph} locale="zh-CN" style={{ width: '100%', height: 500 }} readOnly={readOnly}
      routing={routing}
      view={smart ? { positions, edgeStyles, nodeStyles: new Map() }
        : locks ? { positions, frames: frame, nodeStyles: new Map(), lockedIds: ['a', 'outside', 'a'] } : undefined}
      lockedIds={lockedIds} handleRef={canvas} onPositions={points => {
        if (locks || smart) setPositions(points ?? new Map())
        record('move')
      }}
      onMenu={locks ? (_x, _y, hit) => record('menu-' + hit.node) : undefined}
      nodeRenderers={nodeRenderers} renderNode={named ? ({ name }) => <text data-fallback={name}>{name}</text> : undefined}
      connectionRules={rules} layout={{ mode: 'grid' }}
      onSelect={ids => record('select-' + ids.join(','))}
      onConnect={(...args) => {
        const [source, target, ports] = args
        record('ok-' + source + target + (args.length === 2 ? '' : '/' + JSON.stringify(ports)))
        if (named || smart) setGraph(previous => ({
          ...previous,
          relations: [...previous.relations, { id: 'new-' + previous.relations.length, source, target, ...ports }],
        }))
      }}
      onConnectRejected={({ code, from, to }) => record(code + '-' + from + to)} />
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Fixture /></StrictMode>)
