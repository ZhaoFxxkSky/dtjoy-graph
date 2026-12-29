export interface WorkspaceImageOptions {
  /** Defaults to PNG. */
  format?: 'png' | 'svg'
  /** Fit the graph independently of the camera, or capture the current viewport. */
  area?: 'all' | 'viewport'
  /** Output pixels per graph unit (all) or CSS pixel (viewport). */
  scale?: 1 | 2 | 3
  /** Use the solid workspace background color by default. */
  background?: 'canvas' | 'transparent'
  /** Margin in graph units when exporting all content. Defaults to 24. */
  padding?: number
}

export interface WorkspaceImageResult {
  blob: Blob
  width: number
  height: number
}

const messages = {
  'invalid-target': 'Expected a mounted WorkspaceCanvas SVG or its container.',
  'invalid-options': 'Invalid image format, area, scale, background or padding.',
  empty: 'The workspace has no visible graph to export.',
  'too-large': 'Image dimensions are too large. PNG supports up to 16384 per side and 16777216 pixels.',
  unsupported: 'The browser does not support workspace image export.',
  'render-failed': 'Could not render the workspace image.',
}

export class WorkspaceImageError extends Error {
  readonly code: keyof typeof messages

  constructor(code: keyof typeof messages) {
    super(messages[code])
    this.name = 'WorkspaceImageError'
    this.code = code
  }
}

type Target = SVGSVGElement | HTMLElement
const ns = 'http://www.w3.org/2000/svg'
const shapes = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'text', 'tspan'])
const skip = '.ec-hit,.ec-guide,.ec-port,.ec-lock,.ec-fold,.ec-preview,.ec-marquee,.ec-selection,.ec-flow,.ec-particle,.ec-waypoints,.ec-exits'
const geometry = ['x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r',
  'points', 'dx', 'dy', 'rotate', 'textLength', 'pathLength']
const paints = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linejoin', 'stroke-linecap',
  'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'paint-order']
const textStyles = ['font-size', 'font-family', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline',
  'letter-spacing', 'word-spacing']
const variables = ['--ec-tone', '--ec-frame', '--ec-custom-line']
const safeStyle = (value: string) => value && !/[\\:;{}<>@]|(?:url|var|attr|expression)\s*\(/i.test(value)

function element<K extends keyof SVGElementTagNameMap>(doc: Document, tag: K, attrs: Record<string, string | number> = {}) {
  const el = doc.createElementNS(ns, tag)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value))
  return el
}

function canvas(target: Target) {
  if (!target?.isConnected || typeof target.matches !== 'function') throw new WorkspaceImageError('invalid-target')
  const svg = target.matches('svg.ec-canvas') ? target as SVGSVGElement : target.querySelector<SVGSVGElement>('svg.ec-canvas')
  if (!svg || svg.namespaceURI !== ns) throw new WorkspaceImageError(target.matches('.ec-surface') ? 'empty' : 'invalid-target')
  if (!svg.querySelector('.ec-node')) throw new WorkspaceImageError('empty')
  if (!svg.ownerDocument.defaultView || typeof svg.getBBox !== 'function') throw new WorkspaceImageError('unsupported')
  return svg
}

function copyGeometry(original: SVGElement, copy: SVGElement, omitCamera: boolean) {
  for (const key of geometry) {
    const value = original.getAttribute(key)
    if (value && /^[0-9+.,eE%\s-]+(?:px)?$/.test(value)) copy.setAttribute(key, value)
  }
  const path = original.getAttribute('d')
  if (path && /^[MmZzLlHhVvCcSsQqTtAa0-9+.,eE\s-]+$/.test(path)) copy.setAttribute('d', path)
  const transform = original.getAttribute('transform')
  if (transform && !(omitCamera && transform.startsWith('translate(') && transform.includes('scale(')) &&
    /^[0-9+.,eE()\s-]+$/.test(transform.replace(/translate|scale|rotate|skew[XY]|matrix/g, ''))) {
    copy.setAttribute('transform', transform)
  }
}

// Rebuild the workspace's React marker from known geometry and a fresh local ID.
// No source marker content, fragment ID or URL is ever carried over.
function addArrow(path: SVGElement, id: string) {
  const color = path.getAttribute('stroke') ?? 'none'
  const size = Math.max(9, 2.3 * (parseFloat(path.getAttribute('stroke-width') ?? '') || 1))
  const arrow = element(path.ownerDocument, 'marker', { id, viewBox: '0 0 10 10', markerWidth: size,
    markerHeight: size, refX: 9, refY: 5, orient: 'auto', markerUnits: 'userSpaceOnUse' })
  arrow.append(element(path.ownerDocument, 'path', { d: 'M0 0 10 5 0 10 2 5Z', fill: color }))
  path.before(arrow)
  path.setAttribute('marker-end', 'url(#' + id + ')')
}

function normalWidth(path: SVGElement, copy: SVGElement) {
  const group = path.parentElement!
  const width = Number(group.getAttribute('data-base-width'))
  if (!(width >= 1 && width <= 6)) return
  copy.setAttribute('stroke-width', String(width))
  const pattern = group.getAttribute('data-pattern')
  if (pattern === 'dotted') copy.setAttribute('stroke-dasharray', '0.1 ' + (width + 4))
  if (pattern === 'dashed') copy.setAttribute('stroke-dasharray', (width + 6) + ' ' + (width + 3))
}

function textElement(el: Element) {
  return el.localName === 'text' || el.localName === 'tspan'
}

// Use the host's theme on a temporary, non-interactive SVG. Only known geometry,
// workspace classes and static presentation attributes may enter the document.
function scene(svg: SVGSVGElement, all: boolean) {
  const doc = svg.ownerDocument, win = doc.defaultView!
  const stage = element(doc, 'svg', { class: 'ec-canvas', 'aria-hidden': 'true' })
  stage.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;opacity:0;inset:0'
  const layer = element(doc, 'g')
  stage.append(layer)
  const entries: { copy: SVGElement; marker: boolean; attrs: [string, string][] }[] = []

  function visit(source: Element, parent: SVGElement, slot = false) {
    if (source.namespaceURI !== ns || !shapes.has(source.localName) || source.matches(skip)) return
    const original = source as SVGElement
    const computed = win.getComputedStyle(original)
    if (computed.display === 'none' || computed.visibility === 'hidden') return
    const copy = doc.createElementNS(ns, original.localName)
    copyGeometry(original, copy, all && original.parentNode === svg && !svg.hasAttribute('viewBox'))
    const classes = [...original.classList].filter(c => /^ec-[a-z-]+$/.test(c))
    if (classes.length) copy.setAttribute('class', classes.join(' '))
    if (original.hasAttribute('data-color')) copy.setAttribute('data-color', '')
    const tone = original.getAttribute('data-tone')
    if (tone && ['success','warning','danger','neutral'].includes(tone)) copy.setAttribute('data-tone', tone)
    for (const key of variables) {
      if (!original.style.getPropertyValue(key)) continue
      const value = computed.getPropertyValue(key).trim()
      if (safeStyle(value) && win.CSS.supports('color', value)) copy.style.setProperty(key, value)
    }
    const props = textElement(original) ? paints.concat(textStyles) : paints
    for (const key of props) {
      if (!slot && !original.hasAttribute(key) && !original.style.getPropertyValue(key)) continue
      const value = computed.getPropertyValue(key)
      if (safeStyle(value)) copy.setAttribute(key, value)
    }
    const link = original.classList.contains('ec-link')
    if (link) normalWidth(original, copy)
    const marker = link && /^url\(#[^()\s]+\)$/.test(original.getAttribute('marker-end') ?? '')
    entries.push({ copy, marker, attrs: [] })
    parent.append(copy)
    const custom = slot || classes.some(name =>
      name === 'ec-content' || name === 'ec-badge' || name === 'ec-edge-overlay' || name === 'ec-edge-content')
    for (const child of original.childNodes) {
      if (child.nodeType === 1) visit(child as Element, copy, custom)
      else if (child.nodeType === 3 && textElement(copy)) {
        copy.append(doc.createTextNode((child.nodeValue ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '\ufffd')))
      }
    }
  }

  for (const child of svg.children) visit(child, layer)
  if (!layer.querySelector('.ec-node')) throw new WorkspaceImageError('empty')
  let box: DOMRect
  svg.parentNode!.appendChild(stage)
  try {
    box = layer.getBBox()
    for (const { copy, attrs } of entries) {
      const computed = win.getComputedStyle(copy)
      const keys = copy.localName === 'g' ? ['opacity'] : textElement(copy) ? paints.concat(textStyles) : paints
      for (const key of keys) {
        const value = computed.getPropertyValue(key)
        if (safeStyle(value)) attrs.push([key, value])
      }
    }
  } finally {
    stage.remove()
  }
  let count = 0
  for (const { copy, marker, attrs } of entries) {
    copy.removeAttribute('class')
    copy.removeAttribute('style')
    copy.removeAttribute('data-color')
    copy.removeAttribute('data-tone')
    for (const [key, value] of attrs) copy.setAttribute(key, value)
    if (marker) addArrow(copy, 'ec-arrow-' + ++count)
  }
  return { layer, box }
}

async function png(doc: Document, source: Blob, width: number, height: number): Promise<Blob> {
  const win = doc.defaultView!
  const output = doc.createElement('canvas')
  const context = output.getContext('2d')
  if (!context || !output.toBlob || !win.URL.createObjectURL) throw new WorkspaceImageError('unsupported')
  const url = win.URL.createObjectURL(source)
  try {
    const image = new win.Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new WorkspaceImageError('render-failed'))
      image.src = url
    })
    output.width = width
    output.height = height
    context.drawImage(image, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => output.toBlob(
      result => result ? resolve(result) : reject(new WorkspaceImageError('render-failed')), 'image/png'))
  } finally {
    win.URL.revokeObjectURL(url)
    output.width = output.height = 0
  }
}

/** Export a mounted React or Vue WorkspaceCanvas, without selection or editing overlays. */
export async function exportWorkspaceImage(target: Target, options: WorkspaceImageOptions = {}): Promise<WorkspaceImageResult> {
  if (!options || typeof options !== 'object') throw new WorkspaceImageError('invalid-options')
  const { format = 'png', area = 'all', background = 'canvas', scale = 1, padding = 24 } = options
  if (!['png', 'svg'].includes(format) || !['all', 'viewport'].includes(area) ||
      !['canvas', 'transparent'].includes(background) || ![1, 2, 3].includes(scale) ||
      !Number.isFinite(padding) || padding < 0) throw new WorkspaceImageError('invalid-options')
  try {
    const svg = canvas(target)
    const doc = svg.ownerDocument, win = doc.defaultView!
    const all = area === 'all'
    const { layer, box } = scene(svg, all)
    const frame = all ? { x: box.x - padding, y: box.y - padding,
      width: box.width + padding * 2, height: box.height + padding * 2 } : svg.getBoundingClientRect()
    const x = all ? frame.x : 0, y = all ? frame.y : 0
    if (box.width <= 0 || box.height <= 0 || frame.width <= 0 || frame.height <= 0) throw new WorkspaceImageError('empty')
    const round = all ? Math.ceil : Math.round
    const width = Math.max(1, round(frame.width * scale)), height = Math.max(1, round(frame.height * scale))
    if (![x, y, width, height].every(Number.isFinite) || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
        (format === 'png' && (width > 16384 || height > 16384 || width * height > 16777216))) {
      throw new WorkspaceImageError('too-large')
    }
    const root = element(doc, 'svg', { width, height, viewBox: [x, y, frame.width, frame.height].join(' ') })
    if (background === 'canvas') {
      const color = win.getComputedStyle(svg.closest('.ec-surface') ?? svg).backgroundColor
      root.append(element(doc, 'rect', { x, y, width: frame.width, height: frame.height, fill: color }))
    }
    // Vue's root viewBox includes pan, zoom and xMidYMid letterboxing.
    // React has its own camera transform inside the layer instead.
    if (!all && svg.hasAttribute('viewBox')) {
      const matrix = svg.getCTM()
      if (!matrix) throw new WorkspaceImageError('empty')
      layer.setAttribute('transform', 'matrix(' + [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].join(' ') + ')')
    }
    root.append(layer)
    const xml = new win.XMLSerializer().serializeToString(root)
    const source = new win.Blob([xml], { type: 'image/svg+xml' })
    const blob = format === 'png' ? await png(doc, source, width, height) : source
    return { blob, width, height }
  } catch (error) {
    if (error instanceof WorkspaceImageError) throw error
    throw new WorkspaceImageError('render-failed')
  }
}
