/** World-space center and CSS pixels per graph unit. Null means automatic fit. */
export interface WorkspaceCamera {
  x: number
  y: number
  zoom: number
}

export function readWorkspaceCamera(value: unknown): WorkspaceCamera | null {
  if (value === null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid workspace camera')
  const { x, y, zoom } = value as WorkspaceCamera
  if (![x, y, zoom].every(Number.isFinite) || zoom <= 0 ||
      ![x * zoom, y * zoom, 1 / zoom].every(Number.isFinite)) {
    throw new TypeError('Invalid workspace camera')
  }
  return { x, y, zoom }
}
