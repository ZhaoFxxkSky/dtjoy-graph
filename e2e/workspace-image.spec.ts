import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'

const entry = encodeURI('/@fs/' + resolve('packages/workspace-image/src/index.ts').replaceAll('\\', '/'))

async function snapshot(page: Page) {
  return page.evaluate(async entry => {
    const { exportWorkspaceImage } = await import(entry) as typeof import('../packages/workspace-image/src/index')
    const surface = document.querySelector<HTMLElement>('.ec-surface')!
    const svg = surface.querySelector<SVGSVGElement>('svg.ec-canvas')!
    const before = svg.outerHTML
    const { width, height } = svg.getBoundingClientRect()
    const camera = svg.querySelector(':scope > g')!.getAttribute('transform')!
    const all = await exportWorkspaceImage(surface, { format: 'svg' })
    const viewport = await exportWorkspaceImage(svg, { format: 'svg', area: 'viewport', scale: 2 })
    const raw = await all.blob.text()
    const xml = new DOMParser().parseFromString(raw, 'image/svg+xml')
    const links = [...xml.querySelectorAll('path[marker-end]')]
    const dashed = links.find(path => path.getAttribute('stroke') === 'rgb(247, 190, 114)')
    return {
      raw, camera, width: all.width, height: all.height,
      unchanged: before === svg.outerHTML && surface.querySelectorAll('svg.ec-canvas').length === 1,
      validViewport: viewport.width === Math.round(width * 2) && viewport.height === Math.round(height * 2)
        && (await viewport.blob.text()).includes(camera),
      labels: xml.documentElement.textContent,
      links: links.length,
      arrows: links.every(path => {
        const id = /^url\(#([\w-]+)\)$/.exec(path.getAttribute('marker-end')!)?.[1]
        return id && xml.getElementById(id)?.querySelector('path')?.getAttribute('fill') === path.getAttribute('stroke')
      }),
      dashedWidth: parseFloat(dashed?.getAttribute('stroke-width') ?? ''),
      dash: dashed?.getAttribute('stroke-dasharray')?.split(/[, ]+/).map(parseFloat),
    }
  }, entry)
}

test('React 工作区整图导出与选中、缩放无关，保留分组、箭头、线型和当前视窗', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/?view=explore&analysis=edit&lang=zh&studio=1')
  await expect(page.locator('.ec-particle')).toHaveCount(4)
  await expect(page.locator('.ec-node[data-node-id="payment"]')).toHaveAttribute('aria-pressed', 'true')
  const before = await snapshot(page)
  expect(before).toMatchObject({ unchanged: true, validViewport: true, links: 13, arrows: true, dashedWidth: 2, dash: [8, 5] })
  expect(before.labels).toContain('交易处理')
  expect(before.labels).toContain('事件与归档')
  expect(before.raw).not.toMatch(/var\(|animate|aria-pressed|ec-(?:port|flow|hit|guide|particle|selection)/)
  expect(before.raw).not.toContain(before.camera)

  const edge = page.locator('.ec-edge:not([data-color])').first()
  await edge.press('Enter')
  await expect(edge.locator('.ec-selection')).toHaveCount(1)
  await page.locator('.ec-controls .ec-zoom-in').click()
  const after = await snapshot(page)
  expect(after.camera).not.toBe(before.camera)
  expect(after.validViewport).toBe(true)
  expect(after.unchanged).toBe(true)
  expect(after.raw === before.raw).toBe(true)
  await expect(edge).toHaveAttribute('aria-pressed', 'true')

  const png = await page.evaluate(async entry => {
    const { exportWorkspaceImage } = await import(entry) as typeof import('../packages/workspace-image/src/index')
    const { blob } = await exportWorkspaceImage(document.querySelector<SVGSVGElement>('svg.ec-canvas')!,
      { background: 'transparent' })
    const image = await createImageBitmap(blob)
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 128
      canvas.height = 96
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0, 128, 96)
      const pixels = context.getImageData(0, 0, 128, 96).data
      return { type: blob.type, width: image.width, height: image.height, corner: pixels[3],
        painted: pixels.some((value, i) => i % 4 === 3 && value > 128) }
    } finally { image.close() }
  }, entry)
  expect(png).toEqual({ type: 'image/png', width: after.width, height: after.height, corner: 0, painted: true })
})
