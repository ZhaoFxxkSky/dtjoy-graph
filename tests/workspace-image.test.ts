import { describe, expect, it, vi } from 'vitest'
import { exportWorkspaceImage, WorkspaceImageError, type WorkspaceImageOptions } from '../packages/workspace-image/src/index'

// The Node suite controls the measured geometry and records the SVG sent to
// XMLSerializer. Browser tests exercise the real workspace CSS and rendering.
function fixture() {
  const bounds = { x: -30, y: -12, width: 180, height: 90 }
  const viewport = { x: 70, y: 20, width: 400, height: 340 }
  const measure = vi.fn(() => bounds)
  const url = { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() }
  const paint = vi.fn()
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: paint }),
    toBlob: vi.fn((done: (blob: Blob | null) => void) => done(new Blob(['png'], { type: 'image/png' }))) }
  class Svg {
    nodeType = 1
    namespaceURI = 'http://www.w3.org/2000/svg'
    isConnected = true
    ownerDocument = doc
    style = { getPropertyValue: () => '' }
    children: Svg[] = []
    parentNode?: Svg
    localName: string
    attrs: Record<string, string>
    constructor(tag: string, attrs: Record<string, string> = {}) { this.localName = tag; this.attrs = attrs }
    get childNodes() { return this.children }
    get parentElement() { return this.parentNode }
    get classList() {
      const names = (this.attrs.class ?? '').split(' ')
      return Object.assign(names, { contains: (key: string) => names.includes(key) })
    }
    closest() { return host }
    matches(selector: string) {
      return selector.split(',').some(s => this.classList.contains(s.replace(/^svg\.|^\./, '')))
    }
    querySelector(selector: string): Svg | undefined {
      for (const child of this.children) {
        const found = child.matches(selector) ? child : child.querySelector(selector)
        if (found) return found
      }
    }
    append(child: Svg) { this.children.push(child); child.parentNode = this }
    appendChild(child: Svg) { this.append(child) }
    remove() { this.parentNode!.children = this.parentNode!.children.filter(el => el !== this) }
    getAttribute(key: string) { return this.attrs[key] ?? null }
    hasAttribute(key: string) { return key in this.attrs }
    setAttribute(key: string, value: string) { this.attrs[key] = value }
    removeAttribute(key: string) { delete this.attrs[key] }
    getBBox = measure
    getBoundingClientRect() { return viewport }
    getCTM() { return { a: 0.8, b: 0, c: 0, d: 0.8, e: 0, f: 50 } }
    toJSON() { return { tag: this.localName, ...this.attrs, children: this.children } }
  }
  const doc = {
    createElementNS: (_: string, tag: string) => new Svg(tag),
    createElement: vi.fn(() => canvas),
    defaultView: {
      getComputedStyle: (el: Svg) => ({ backgroundColor: 'rgb(246, 249, 252)',
        getPropertyValue: (key: string) => el.attrs[key] ?? '' }),
      Blob,
      Image: class { onload!: () => void; set src(_value: string) { this.onload() } },
      URL: url,
      XMLSerializer: class { serializeToString(root: Svg) { return JSON.stringify(root) } },
    },
  }
  const host = new Svg('div', { class: 'ec-surface' })
  const svg = new Svg('svg', { class: 'ec-canvas' })
  const group = new Svg('g', { transform: 'translate(20 30) scale(0.5)' })
  const card = new Svg('rect', { class: 'ec-node', 'aria-pressed': 'true', fill: '#abc', width: '120', height: '60' })
  host.append(svg)
  svg.append(group)
  group.append(card)
  return { host, svg, group, card, Svg, viewport, bounds, measure, url, canvas, paint, doc,
    target: host as unknown as HTMLElement, direct: svg as unknown as SVGSVGElement }
}

describe('exportWorkspaceImage', () => {
  it('imports in Node and rejects missing, detached and empty workspaces with typed errors', async () => {
    const { target, svg } = fixture()
    const missing = exportWorkspaceImage(null as unknown as HTMLElement)
    await expect(missing).rejects.toBeInstanceOf(WorkspaceImageError)
    await expect(missing).rejects.toMatchObject({ code: 'invalid-target' })
    svg.remove()
    await expect(exportWorkspaceImage(target)).rejects.toMatchObject({ code: 'empty' })
    svg.isConnected = false
    await expect(exportWorkspaceImage(svg as unknown as SVGSVGElement)).rejects.toMatchObject({ code: 'invalid-target' })
  })

  it('rejects invalid runtime options before measuring', async () => {
    const { target, measure } = fixture()
    for (const options of [{ scale: 4 }, { scale: '2' }, { format: 'pdf' }, { area: 'selection' },
      { background: '#abc' }, { padding: -1 }, { padding: NaN }, { padding: Infinity }, null]) {
      await expect(exportWorkspaceImage(target, options as WorkspaceImageOptions)).rejects.toMatchObject({ code: 'invalid-options' })
    }
    expect(measure).not.toHaveBeenCalled()
  })

  it('frames all graph geometry with padding independent of the React camera and leaves the source intact', async () => {
    const { target, host, group, svg } = fixture()
    const before = JSON.stringify(svg)
    const result = await exportWorkspaceImage(target, { format: 'svg', scale: 2 })
    expect(result).toMatchObject({ width: 456, height: 276 })
    expect(result.blob.type).toBe('image/svg+xml')
    const text = await result.blob.text()
    expect(JSON.parse(text)).toMatchObject({ viewBox: '-54 -36 228 138' })
    expect(text).toContain('rgb(246, 249, 252)')
    expect(text).not.toContain('translate(')
    expect(text).not.toContain('aria-pressed')
    expect(JSON.stringify(svg)).toBe(before)
    expect(host.children).toEqual([svg])
    const viewport = await exportWorkspaceImage(target, { area: 'viewport', format: 'svg' })
    expect(await viewport.blob.text()).toContain(group.attrs.transform)
  })

  it('uses the Vue viewport transform including letterboxing, with no padding or opaque backdrop', async () => {
    const { direct, group } = fixture()
    direct.setAttribute('viewBox', '0 0 500 300')
    group.removeAttribute('transform')
    const result = await exportWorkspaceImage(direct, {
      format: 'svg', area: 'viewport', scale: 3, padding: 100, background: 'transparent',
    })
    expect(result).toMatchObject({ width: 1200, height: 1020 })
    const text = await result.blob.text()
    expect(text).toContain('matrix(0.8 0 0 0.8 0 50)')
    expect(text).not.toContain('rgb(246, 249, 252)')
  })

  it('only keeps static primitives and presentation values, and restores explicit edge widths', async () => {
    const { target, Svg, group, card } = fixture()
    const url = 'url(https://example.invalid/test.svg)'
    card.setAttribute('onclick', 'unsafe()')
    card.setAttribute('fill', url)
    for (const tag of ['foreignObject', 'image', 'script', 'a', 'use', 'animate', 'style', 'animateTransform']) {
      group.append(new Svg(tag, { href: url, onload: 'unsafe()' }))
    }
    for (const name of ['ec-guide', 'ec-hit', 'ec-port', 'ec-lock', 'ec-marquee', 'ec-selection', 'ec-flow', 'ec-particle', 'ec-preview']) {
      group.append(new Svg('path', { class: name, d: 'M15 50L100 0' }))
    }
    group.setAttribute('data-base-width', '2')
    group.setAttribute('data-pattern', 'dashed')
    group.append(new Svg('path', { class: 'ec-link', 'stroke-width': '3.4', 'marker-end': url, d: 'M4 0L20 0' }))
    const text = await (await exportWorkspaceImage(target, { format: 'svg' })).blob.text()
    expect(text).not.toMatch(/example\.invalid|unsafe|onclick|onload|script|foreignObject|animate|M15 50/)
    expect(text).toContain('M4 0L20 0')
    expect(text).toContain('"stroke-width":"2"')
    expect(text).toContain('"stroke-dasharray":"8 5"')
  })

  it('checks PNG limits after scaling, before allocating a canvas, and allows larger vector exports', async () => {
    const { target, bounds, doc, url } = fixture()
    for (const [width, height] of [[8193, 10], [10, 8193], [2049, 2048]]) {
      Object.assign(bounds, { width, height })
      await expect(exportWorkspaceImage(target, { scale: 2, padding: 0 })).rejects.toMatchObject({ code: 'too-large' })
    }
    expect(doc.createElement).not.toHaveBeenCalled()
    expect(url.createObjectURL).not.toHaveBeenCalled()
    await expect(exportWorkspaceImage(target, { format: 'svg', scale: 2, padding: 0 })).resolves.toMatchObject({ width: 4098 })
  })

  it('cleans up measurement errors, temporary image URLs and bitmap buffers on success and failure', async () => {
    const { host, svg, target, measure, canvas, paint, url } = fixture()
    measure.mockImplementationOnce(() => { throw new Error('no layout') })
    await expect(exportWorkspaceImage(target)).rejects.toMatchObject({ code: 'render-failed' })
    expect(host.children).toEqual([svg])
    const result = await exportWorkspaceImage(target)
    expect(result.blob.type).toBe('image/png')
    expect(paint).toHaveBeenCalledWith(expect.anything(), 0, 0, 228, 138)
    expect(canvas).toMatchObject({ width: 0, height: 0 })
    canvas.toBlob.mockImplementationOnce(done => done(null))
    await expect(exportWorkspaceImage(target)).rejects.toMatchObject({ code: 'render-failed' })
    expect(url.revokeObjectURL).toHaveBeenCalledTimes(2)
    expect(canvas).toMatchObject({ width: 0, height: 0 })
  })
})
