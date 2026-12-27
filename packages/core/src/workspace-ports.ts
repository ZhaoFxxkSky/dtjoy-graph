import type { NodeSpec, WorkspaceNodePorts, WorkspacePortSelection } from './types.js'

export type { WorkspaceNodePorts, WorkspacePortSelection } from './types.js'

/** Port names are case sensitive and unique within a direction. */
export function validWorkspacePorts(ports: unknown): ports is WorkspaceNodePorts {
  if (!ports || typeof ports !== 'object' || Array.isArray(ports)) return false
  const keys = Object.keys(ports)
  if (!keys.length || keys.some(key => key !== 'inputs' && key !== 'outputs')) return false
  let defined = false
  for (const names of Object.values(ports)) {
    if (names === undefined) continue
    defined = true
    if (!Array.isArray(names) || !names.length || names.length > 3 || new Set(names).size !== names.length) return false
    for (const name of names) {
      if (typeof name !== 'string' || !name || name.length > 24 || name.trim() !== name || /[\u0000-\u001f\u007f]/.test(name)) return false
    }
  }
  return defined
}

/** Clicking a card, or loading an older edge, uses the first named port on that side. */
export function workspaceConnectionPorts(
  source: NodeSpec, target: NodeSpec, ports: WorkspacePortSelection = {},
): WorkspacePortSelection {
  const sourcePort = ports.sourcePort ?? source.ports?.outputs?.[0]
  const targetPort = ports.targetPort ?? target.ports?.inputs?.[0]
  return {
    ...(sourcePort !== undefined && { sourcePort }),
    ...(targetPort !== undefined && { targetPort }),
  }
}

export function workspacePortOffset(index: number, count: number, height: number): number {
  return (index - (count - 1) / 2) * Math.min(22, height / Math.max(1, count))
}
