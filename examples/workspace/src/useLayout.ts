import { useEffect, useState } from 'react'
import {
  createWorkspaceLayoutRunner, type StrataData, type WorkspaceLayout,
  type WorkspaceLayoutResult, type WorkspacePosition,
} from 'dtjoy-graph/headless'
import LayoutWorker from 'dtjoy-graph/workspace-worker?worker&inline'

type Fixture = { data: StrataData, positions: Map<string, WorkspacePosition> }
type Mode = WorkspaceLayout | 'domain'
type Completed = WorkspaceLayoutResult & { elapsed: number, source: Fixture, mode: Mode }

/** Ignore renames and display settings when scheduling layout. Keep partial file coordinates pinned. */
export function useLayout(source: Fixture, mode: Mode) {
  const [result,setResult] = useState<Completed>()
  const [failed,setFailed] = useState(false)
  const preset = mode === 'domain' && source.positions.size === source.data.nodes.length
  useEffect(()=>{
    setFailed(false)
    setResult(undefined)
    if (preset) return
    let active = true
    const runner = createWorkspaceLayoutRunner({createWorker:()=>new LayoutWorker()})
    const start = performance.now()
    void runner.run(source.data, mode === 'domain' ? {} : {mode}).then(response=>{
      if (!active) return
      if (mode === 'domain') for (const [id,pos] of source.positions) response.positions.set(id,pos)
      setResult({...response,source,mode,elapsed:performance.now()-start})
    }).catch(()=>{if(active) setFailed(true)})
    return ()=>{active=false; runner.dispose()}
  },[source,mode,preset])
  if (preset) return {positions:source.positions,engine:'preset' as const,elapsed:0}
  if (result?.mode === mode && result.source === source) return result
  if (failed) return {positions:mode==='domain' ? source.positions : undefined,engine:'fallback' as const,elapsed:0}
  return undefined
}
