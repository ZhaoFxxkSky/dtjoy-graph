import { workspaceCoordinates, type WorkspaceLayoutInput } from '@dtjoy-graph/layout/workspace'

export interface LayoutRequest {
  id: number
  input: WorkspaceLayoutInput
}

export type LayoutReply = { id: number; coordinates: Float64Array } | { id: number; failed: true }

// Keep the module safe to inspect on a server and avoid installing handlers on a Window.
if (typeof self !== 'undefined' && typeof document === 'undefined') {
  const scope = self as unknown as {
    onmessage: (event: MessageEvent<LayoutRequest>) => void
    postMessage(reply: LayoutReply, transfer?: ArrayBuffer[]): void
  }
  scope.onmessage = ({ data: { id, input } }) => {
    try {
      const coordinates = workspaceCoordinates(input)
      scope.postMessage({ id, coordinates }, [coordinates.buffer as ArrayBuffer])
    } catch {
      // The runner replays this snapshot locally, preserving the original exception if it also fails.
      scope.postMessage({ id, failed: true })
    }
  }
}
