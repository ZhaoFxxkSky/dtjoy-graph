import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

async function openFixture(page: Page) {
  const entry = fileURLToPath(new URL('../tests/vue-workspace.fixture.ts', import.meta.url)).replaceAll('\\', '/')
  await page.route('**/vue-workspace-fixture.html', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><div id="app"></div><script type="module" src="/@fs/${encodeURI(entry)}"></script>`,
  }))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/vue-workspace-fixture.html')
}

test('Vue 受控对齐固定可见选中的基准，等距分布忽略隐藏的基准', async ({ page }) => {
  await openFixture(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const node = (id: string) => page.locator('.ec-node[data-node-id="' + id + '"]')
  const moves = page.locator('#moves')
  await node('pay').press('Enter')
  await node('report').press('Shift+Enter')
  await button('顶对齐 order').click()
  await button('切换只读').click()
  await button('顶对齐 report').click()
  await expect(moves).toHaveText('0')
  await button('切换只读').click()
  const anchorBox = await node('report').boundingBox()
  await button('顶对齐 report').click()
  await button('顶对齐 report').click()
  await expect(moves).toHaveText('1')
  expect(await node('report').boundingBox()).toEqual(anchorBox)
  await expect(node('pay')).toHaveAttribute('transform', 'translate(265 100)')
  await node('order').press('Shift+Enter')
  await button('水平等距').click()
  await expect(moves).toHaveText('2')
  await expect(node('pay')).toHaveAttribute('transform', 'translate(250 100)')
  await expect(node('order')).toHaveAttribute('transform', 'translate(0 0)')
  await expect(node('report')).toHaveAttribute('transform', 'translate(500 100)')
})

test('Vue 锁定位置后仍可选中、右键、连线和作为指定基准，自动布局仅回传锁定坐标', async ({ page }) => {
  await openFixture(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const pay = page.locator('.ec-node[data-node-id="pay"]')
  const report = page.locator('.ec-node[data-node-id="report"]')
  const moves = page.locator('#moves')
  await button('切换支付锁').click()
  await expect(pay).toHaveAttribute('data-locked', 'true')
  await expect(pay).toHaveAccessibleName('pay · pay · 位置锁定')
  await expect(pay).toHaveCSS('cursor', 'pointer')
  await expect(page.locator('.ec-lock')).toHaveCount(1)
  await pay.click()
  await expect(pay).toHaveAttribute('aria-pressed', 'true')
  await pay.click({ button: 'right' })
  await expect(page.locator('#hit')).toHaveText('pay')
  await button('从此节点连线 pay').click()
  await report.click()
  await expect(page.locator('#hit')).toHaveText('pay → report')
  await button('从此节点连线 report').click()
  await pay.click()
  await expect(page.locator('#hit')).toHaveText('report → pay')
  await pay.press('ArrowDown')
  await report.press('Shift+Enter')
  await button('顶对齐').click()
  await expect(moves).toHaveText('0')
  await button('顶对齐 pay').click()
  await expect(report).toHaveAttribute('transform', 'translate(500 0)')
  await pay.press('ArrowDown')
  await expect(report).toHaveAttribute('transform', 'translate(500 10)')
  await page.locator('.ec-node[data-node-id="order"]').press('Shift+Enter')
  await button('水平等距').click()
  await expect(moves).toHaveText('2')
  await button('自动布局').click()
  await expect(page.locator('#saved')).toHaveText('pay')
  await expect(pay).toHaveAttribute('transform', 'translate(265 0)')
  await button('切换支付锁').click()
  await expect(pay).not.toHaveAttribute('data-locked')
  await expect(pay).toHaveAccessibleName('pay · pay')
  await button('自动布局').click()
  await expect(page.locator('#saved')).toHaveText('')
  await expect(moves).toHaveText('4')
})

test('Vue 锁定节点不能发起拖动，混合选区和分组只移动未锁项，拖动时加锁撤回预览', async ({ page }) => {
  await openFixture(page)
  const pay = page.locator('.ec-node[data-node-id="pay"]')
  const order = page.locator('.ec-node[data-node-id="order"]')
  const group = page.getByRole('button', { name: '交易组 · 2/3' })
  const lock = page.getByRole('button', { name: '切换支付锁' })
  const moves = page.locator('#moves')
  async function drag(item: typeof pay) {
    const box = (await item.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 22, y + 18, { steps: 3 })
  }
  await drag(pay)
  await expect(pay).toHaveAttribute('data-drag', 'true')
  await lock.press('Enter')
  await expect(pay).toHaveAttribute('data-drag', 'false')
  await page.mouse.up()
  await group.click()
  await drag(pay)
  await page.mouse.up()
  await expect(moves).toHaveText('0')
  await expect(order).toHaveAttribute('transform', 'translate(0 0)')
  for (const item of [order, group]) {
    const before = (await order.boundingBox())!
    await drag(item)
    await expect(order).toHaveAttribute('data-drag', 'true')
    await expect(pay).toHaveAttribute('data-drag', 'false')
    await page.mouse.up()
    await expect(group).toHaveAttribute('aria-pressed', 'true')
    await expect(pay).toHaveAttribute('transform', 'translate(265 0)')
    expect((await order.boundingBox())!.x - before.x).toBeCloseTo(22, 1)
  }
  await expect(moves).toHaveText('2')
})

test('Vue 智能避障让命中路径、流动动画和路线报告跟随卡片位置', async ({ page }) => {
  await openFixture(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const edge = page.locator('.ec-edge[data-edge-id="order||pay"]')
  const link = edge.locator('.ec-link')
  const read = async () => {
    await button('读取路线').click()
    return JSON.parse(await page.locator('#hit').innerText())
  }
  await button('切换智能避障').click()
  await expect(edge).toHaveAttribute('data-routing', 'smart')
  await expect(edge).toHaveAttribute('data-blocked', 'false')
  await expect(edge.locator('.ec-edge-label')).toBeVisible()
  await expect(link).toHaveAttribute('stroke-dasharray', '10 7')
  expect(await read()).toEqual([
    { id: 'order||pay', blocked: false, obstacleIds: ['report'] },
    { id: 'sync', blocked: false, obstacleIds: [] },
    { id: 'retry', blocked: false, obstacleIds: ['report'] },
  ])
  async function checkPath() {
    const d = (await link.getAttribute('d'))!
    await expect(edge.locator('animateMotion')).toHaveAttribute('path', d)
    await expect(page.locator('.ec-hit[data-edge-id="order||pay"]')).toHaveAttribute('d', d)
    return d
  }
  const detour = await checkPath()
  await button('外部适应').click()
  expect(await link.evaluate(el => {
    const p = el as SVGPathElement
    const { x, y, width, height } = p.ownerSVGElement!.viewBox.baseVal
    const b = p.getBBox()
    return b.x >= x && b.y >= y && b.x + b.width <= x + width && b.y + b.height <= y + height
  })).toBe(true)
  const obstacle = page.locator('.ec-node[data-node-id="report"]')
  await obstacle.press('Shift+ArrowDown')
  await obstacle.press('Shift+ArrowDown')
  expect((await read())[0].obstacleIds).toEqual([])
  expect(await checkPath()).not.toBe(detour)
  await button('切换智能避障').click()
  await expect(edge).toHaveAttribute('data-routing', 'orthogonal')
  expect(await read()).toEqual([])
})

test('Vue 小地图按实际视口导航，缩放、拖动和居中保持只读选区与坐标', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openFixture(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const canvas = page.locator('svg.ec-canvas')
  const minimap = page.getByRole('group', { name: '小地图' })
  const viewport = minimap.locator('.ec-map-window')
  const viewBox = async () => (await canvas.getAttribute('viewBox'))!.split(' ').map(Number)
  const aspect = () => viewport.evaluate(el => {
    // Firefox includes the decorative stroke in the client rect. Measure
    // the SVG geometry, retaining any scale applied by the viewport.
    const frame = el as SVGGraphicsElement
    const { width, height } = frame.getBBox()
    const matrix = frame.getScreenCTM()!
    return width * Math.hypot(matrix.a, matrix.b) / (height * Math.hypot(matrix.c, matrix.d))
  })
  const centered = async (id: string) => {
    const card = (await page.locator('.ec-node[data-node-id="' + id + '"] .ec-card').boundingBox())!
    const stage = (await canvas.boundingBox())!
    expect(card.x + card.width / 2).toBeCloseTo(stage.x + stage.width / 2, 1)
    expect(card.y + card.height / 2).toBeCloseTo(stage.y + stage.height / 2, 1)
  }
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 5 })
    await page.mouse.up()
  }
  await expect(canvas).toBeVisible()
  await expect(minimap).toHaveCount(0)
  await button('切换只读').click()
  await button('切换小地图').click()
  await page.locator('.ec-node[data-node-id="order"]').press('Enter')
  await expect(minimap.locator('[data-map-id="order"]')).toHaveAttribute('data-active', 'true')
  await expect(canvas.locator('.ec-minimap')).toHaveCount(0)
  const desktop = (await canvas.boundingBox())!, mini = (await minimap.boundingBox())!
  expect(desktop.x + desktop.width - mini.x - mini.width).toBeCloseTo(10, 1)
  expect(desktop.y + desktop.height - mini.y - mini.height).toBeCloseTo(10, 1)
  expect(mini.width).toBeLessThanOrEqual(132)
  const initial = await viewBox()
  await button('切换工具栏').click()
  await expect(page.locator('.ec-controls')).toHaveCount(0)
  await button('外部放大').click()
  expect((await viewBox())[2]).toBeCloseTo(initial[2] / 3)
  await expect.poll(aspect).toBeCloseTo(900 / 540, 2)
  const box = (await viewport.boundingBox())!
  await drag(box.x + box.width * 0.25, box.y + box.height * 0.8, 8, 4)
  const moved = (await viewport.boundingBox())!
  expect(moved.x - box.x).toBeCloseTo(8, 0)
  expect(moved.y - box.y).toBeCloseTo(4, 0)
  await drag(desktop.x + 16, desktop.y + desktop.height - 16, 32, -12)
  expect((await viewport.boundingBox())!.x).toBeLessThan(moved.x)
  await minimap.press('Home')
  expect(await viewBox()).toEqual(initial)
  await minimap.press('ArrowRight')
  expect((await viewBox())[0]).toBeGreaterThan(initial[0])
  await minimap.press('0')
  await button('外部放大').click()
  await button('切换尺寸').click()
  await expect.poll(aspect).toBeCloseTo(360 / 600, 2)
  const narrow = (await canvas.boundingBox())!
  expect((await minimap.boundingBox())!.y - narrow.y).toBeCloseTo(8, 1)
  await minimap.locator('[data-map-id="pay"]').click()
  await expect(minimap).toBeFocused()
  await centered('pay')
  // Use keyboard activation to verify that focusNode preserves the caller's focus.
  // A pointer click on a native button does not move focus on all engines.
  await button('定位报表').press('Enter')
  await centered('report')
  await expect(button('定位报表')).toBeFocused()
  await expect(page.locator('.ec-node[aria-pressed="true"]')).toHaveAttribute('data-node-id', 'order')
  await expect(page.locator('#moves')).toHaveText('0')
  await button('外部适应').click()
  expect(await viewBox()).toEqual(initial)
  await button('切换小地图').click()
  await expect(minimap).toHaveCount(0)
  expect(errors).toEqual([])
})

test('Vue 分组标题控制可见成员，流动样式响应系统偏好', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openFixture(page)
  const title = page.getByRole('button', { name: '交易组 · 2/3' })
  const frame = page.locator('.ec-frame[data-frame-id="team"]')
  const edge = page.locator('.ec-edge[data-edge-id="order||pay"]')
  const particles = page.locator('.ec-particle')
  await expect(title).toBeVisible()
  await expect(particles).toHaveCount(3)
  await expect(edge.locator('.ec-link')).toHaveCSS('stroke', 'rgb(17, 98, 172)')
  await expect(edge.locator('.ec-link')).toHaveAttribute('stroke-dasharray', '10 7')
  await expect(page.locator('.ec-edge[data-edge-id="sync"] .ec-link')).toHaveAttribute('stroke-linecap', 'round')
  await expect(particles.locator('animateMotion')).toHaveCount(3)
  expect(await particles.locator('animateMotion').evaluateAll(nodes => nodes.map(n => n.getAttribute('dur'))))
    .toEqual(['3.8s', '2.3s', '1.2s'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(particles).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(particles).toHaveCount(3)

  await title.click()
  await expect(page.locator('.ec-node[aria-pressed="true"]')).toHaveCount(2)
  await expect(frame).toHaveAttribute('data-active', 'true')
  await edge.press('Enter')
  await expect(edge).toHaveAttribute('aria-pressed', 'true')
  await title.press('Enter')
  await expect(title).toHaveAttribute('aria-pressed', 'true')
  await expect(edge).toHaveAttribute('aria-pressed', 'false')

  const boxes = () => page.locator('.ec-node, .ec-frame-title, .ec-frame').evaluateAll(nodes =>
    nodes.map(node => {
      const { x, y } = node.getBoundingClientRect()
      return { id: node.getAttribute('data-node-id'), x, y }
    }))
  const drag = async () => {
    const box = (await title.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 28, y + 36, { steps: 4 })
    await page.mouse.up()
  }
  const before = await boxes()
  await drag()
  await expect(page.locator('#moves')).toHaveText('1')
  const after = await boxes()
  expect(after).toHaveLength(5)
  after.forEach(({ id, x, y }, index) => {
    expect(x - before[index].x).toBeCloseTo(id === 'report' ? 0 : 28, 1)
    expect(y - before[index].y).toBeCloseTo(id === 'report' ? 0 : 36, 1)
  })
  const d = await edge.locator('.ec-link').getAttribute('d')
  await expect(edge.locator('animateMotion')).toHaveAttribute('path', d!)
  await page.getByRole('button', { name: '切换只读' }).click()
  await drag()
  await expect(page.locator('#moves')).toHaveText('1')
  expect(await boxes()).toEqual(after)
  expect(errors).toEqual([])
})

test('Vue 正交路由和吸附可独立切换，按住 Alt 临时释放并保留下载坐标', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.setViewportSize({ width: 1390, height: 900 })
  await page.goto('/live.html')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const node = page.locator('.ec-node[data-node-id="order"]')
  const guide = page.locator('.ec-guide[data-axis="y"]')
  const drag = async () => {
    const box = (await node.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 27, y + 3, { steps: 4 })
  }
  await button('暂停回放').click()
  await expect(button('正交连线')).toHaveAttribute('aria-pressed', 'false')
  await button('正交连线').click()
  await expect(page.locator('.ec-edge[data-blocked="false"]')).toHaveCount(8)
  await expect(page.locator('.ec-link').first()).toHaveAttribute('d', /L/)
  await drag()
  await expect(guide).toHaveCount(1)
  await page.keyboard.down('Alt')
  await expect(guide).toHaveCount(0)
  const free = await node.getAttribute('transform')
  await page.keyboard.up('Alt')
  await expect(guide).toHaveCount(1)
  await page.mouse.up()
  await expect(guide).toHaveCount(0)
  await expect(node).toHaveAttribute('transform', / 0\)$/)
  expect(await node.getAttribute('transform')).not.toBe(free)

  await button('智能吸附').click()
  await drag()
  await expect(guide).toHaveCount(0)
  await page.mouse.up()
  const position = (await node.getAttribute('transform'))!
  await button('下一批').click()
  await button('全图浏览').click()
  await button('服务拓扑').click()
  await expect(node).toHaveAttribute('transform', position)
  await expect(button('智能吸附')).toHaveAttribute('aria-pressed', 'false')
  const download = page.waitForEvent('download')
  await button('下载工作区').click()
  const snapshot = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  expect(snapshot.routing).toBe('orthogonal')
  expect(snapshot.positions.find((p: { id: string }) => p.id === 'order').y).toBeGreaterThan(0)

  await page.setViewportSize({ width: 320, height: 740 })
  await expect(button('正交连线')).toBeVisible()
  await button('正交连线').click()
  await expect(page.locator('.ec-link').first()).toHaveAttribute('d', /Q/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.setViewportSize({ width: 1390, height: 900 })
  await expect(node).toHaveAttribute('transform', position)
  expect(errors).toEqual([])
})
