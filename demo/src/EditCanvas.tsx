import type { StrataData, WorkspaceView } from 'dtjoy-graph/headless'
import { WorkspaceCanvas, type WorkspaceCanvasProps } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import './edit-canvas.css'

interface Props extends WorkspaceView {
  handleRef: WorkspaceCanvasProps['handleRef']
  snap: boolean
  data: StrataData
  zh: boolean
  light: boolean
  nodeId?: string
  edgeId?: string
  selectedIds: readonly string[]
  onNode: (id: string) => void
  onSelect: (ids: string[]) => void
  onEdge: (id: string) => void
  onConnect: NonNullable<WorkspaceCanvasProps['onConnect']>
  onMenu: NonNullable<WorkspaceCanvasProps['onMenu']>
  onPositions: NonNullable<WorkspaceCanvasProps['onPositions']>
}

export function EditCanvas({
  handleRef, snap, data, zh, light, nodeId, edgeId, selectedIds, onNode, onEdge, onSelect, onConnect, onMenu, onPositions, ...view
}: Props) {
  return (
    <WorkspaceCanvas handleRef={handleRef} snap={snap} data={data} view={view} locale={zh ? 'zh-CN' : 'en'} light={light} readOnly={false}
      selectedIds={selectedIds.length || !nodeId ? selectedIds : [nodeId]} edgeId={edgeId}
      onSelect={ids => ids.length === 1 ? onNode(ids[0]) : onSelect(ids)} onEdge={onEdge}
      onConnect={onConnect} onMenu={onMenu} onPositions={onPositions} />
  )
}
