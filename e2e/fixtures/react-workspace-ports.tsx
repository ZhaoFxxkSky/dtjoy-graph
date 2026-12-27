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
const named = new URLSearchParams(location.search).has('named')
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

function Fixture() {
  const canvas = useRef<WorkspaceCanvasHandle>(null)
  const [graph, setGraph] = useState(named ? namedData : data)
  const [readOnly, setReadOnly] = useState(false)
  const [rules, setRules] = useState<WorkspaceConnectionRules | undefined>(strict)
  const [events, setEvents] = useState<string[]>([])
  const record = (value: string) => setEvents(list => [...list, value])
  return <>
    <button onClick={() => setRules(undefined)}>Default</button>
    <button onClick={() => setRules({ allowSelf: true })}>Free</button>
    <button onClick={() => setRules(strict)}>Strict</button>
    <button onClick={() => setRules(custom)}>Custom</button>
    <button onClick={() => setReadOnly(value => !value)}>Read only</button>
    {['a', 'c'].map(id => <button key={id} onClick={() => record('align-' + canvas.current?.align('top', id))}>
      Top to {id}
    </button>)}
    <output id="events">{events.join(' ')}</output>
    <WorkspaceCanvas data={graph} locale="zh-CN" style={{ width: '100%', height: 500 }} readOnly={readOnly}
      handleRef={canvas} onPositions={() => record('move')}
      nodeRenderers={nodeRenderers} renderNode={named ? ({ name }) => <text data-fallback={name}>{name}</text> : undefined}
      connectionRules={rules} layout={{ mode: 'grid' }}
      onSelect={ids => record('select-' + ids.join(','))}
      onConnect={(...args) => {
        const [source, target, ports] = args
        record('ok-' + source + target + (args.length === 2 ? '' : '/' + JSON.stringify(ports)))
        if (named) setGraph(previous => ({
          ...previous,
          relations: [...previous.relations, { id: 'new-' + previous.relations.length, source, target, ...ports }],
        }))
      }}
      onConnectRejected={({ code, from, to }) => record(code + '-' + from + to)} />
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Fixture /></StrictMode>)
