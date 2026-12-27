import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { StrataData } from 'dtjoy-graph'
import { LayerList, StrataCanvas } from 'dtjoy-graph/react'

const query = new URLSearchParams(location.search)
const graph = (id: string): StrataData => ({
  version: 2,
  layers: [{ id, name: id }],
  nodes: [{ id: `node-${id}`, layer: id, label: id }],
  relations: [],
})
const a = graph('Alpha')
const b = graph('Beta')

function Harness() {
  const [data, setData] = useState<StrataData | null>(query.has('initial') ? a : null)
  const [mounted, setMounted] = useState(true)
  const [log, setLog] = useState<string[]>([])
  const record = (entry: string) => setLog((previous) => [...previous, entry])
  return (
    <>
      <button onClick={() => setData(a)}>A</button>
      <button onClick={() => setData(b)}>B</button>
      <button onClick={() => record('render')}>Render</button>
      <button onClick={() => setMounted(false)}>Unmount</button>
      <output>{log.join(' ')}</output>
      {mounted && (
        <StrataCanvas
          data={data}
          options={{ layoutWorker: query.has('worker') ? 0 : false }}
          onLayers={(layers) => record(layers[0].id)}
          onLayout={({ pending, worker }) => record(pending ? 'pending' : worker ? 'worker' : 'sync')}
          onIssues={query.has('issues') ? (issues) => record(`issues=${issues.length}`) : undefined}
          onReady={() => { record('ready') }}
        >
          <LayerList />
        </StrataCanvas>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(query.has('strict') ? <StrictMode><Harness /></StrictMode> : <Harness />)
