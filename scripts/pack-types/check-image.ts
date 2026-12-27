// This fixture also runs in a browser project without either framework installed.
import {
  exportWorkspaceImage, WorkspaceImageError,
  type WorkspaceImageOptions, type WorkspaceImageResult,
} from 'dtjoy-graph/workspace-image'

export async function capture(svg: SVGSVGElement, host: HTMLElement) {
  const options: WorkspaceImageOptions = {
    format: 'png', area: 'all', scale: 2, background: 'canvas', padding: 24,
  }
  const pending: Promise<WorkspaceImageResult> = exportWorkspaceImage(host, options)
  const { blob, width, height } = await pending
  const result: [Blob, number, number] = [blob, width, height]
  const vector = exportWorkspaceImage(svg, {
    format: 'svg', area: 'viewport', scale: 1, background: 'transparent',
  })
  return [result, await vector, await exportWorkspaceImage(host), await exportWorkspaceImage(svg, { scale: 3 })]
}

export function isInvalidTarget(error: unknown): boolean {
  return error instanceof WorkspaceImageError && error.code === 'invalid-target'
}

declare const element: HTMLElement
// @ts-expect-error Only PNG and SVG output are supported.
exportWorkspaceImage(element, { format: 'jpeg' })
// @ts-expect-error Export scale is limited to 1, 2 or 3.
exportWorkspaceImage(element, { scale: 4 })
// @ts-expect-error Only the full graph or viewport can be exported.
exportWorkspaceImage(element, { area: 'selection' })
// @ts-expect-error A selector string is not an element.
exportWorkspaceImage('.ec-canvas')
