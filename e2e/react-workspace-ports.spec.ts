import { expect, test, type Locator, type Page } from '@playwright/test'
import { resolve } from 'node:path'

async function ports(page: Page, named = false) {
  // Keep Vite's React preamble and replace only this page's application entry.
  const entry = '/@fs/' + resolve('e2e/fixtures/react-workspace-ports.tsx').replaceAll('\\', '/')
  await page.route('**/src/main.tsx*', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'import ' + JSON.stringify(encodeURI(entry)),
  }))
  await page.goto(named ? '/?named' : '/')
  const port = (id: string, name?: string) => page.locator('[data-port-id="' + id + '"]' + (name ? '[data-port-name="' + name + '"]' : ''))
  const input = (id: string, name: string) => page.locator('[data-input-id="' + id + '"][data-port-name="' + name + '"]')
  const node = (id: string) => page.locator('[data-node-id="' + id + '"]')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(port('a').first()).toBeVisible()
  return { port, input, node, button, events: page.locator('#events'), issue: page.locator('.ec-connection-issue') }
}

async function center(item: Locator) {
  const rect = (await item.boundingBox())!
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

test('React 按指定节点顶对齐，仅在可编辑选区实际变化时提交一次', async ({ page }) => {
  const { button, node, events } = await ports(page)
  await node('c').press('Enter')
  await node('b').press('Shift+Enter')
  const anchor = await center(node('c')), other = await center(node('a')), moving = await center(node('b'))
  expect(moving.y).toBeLessThan(anchor.y)
  await button('Top to a').click()
  await button('Read only').click()
  await button('Top to c').click()
  await expect(events).toHaveText('select-c select-c,b align-false align-false')
  expect(await center(node('b'))).toEqual(moving)
  await button('Read only').click()
  await button('Top to c').click()
  await button('Top to c').click()
  await expect(events).toHaveText('select-c select-c,b align-false align-false move align-true align-false')
  expect(await center(node('c'))).toEqual(anchor)
  expect(await center(node('a'))).toEqual(other)
  expect(await center(node('b'))).toEqual({ x: moving.x, y: anchor.y })
})

test('React 命名端口拖动预览和保存后的端点与选中的圆点对齐', async ({ page }) => {
  const { port, input, node, events, issue } = await ports(page, true)
  await expect(node('a').locator('[data-decision]')).toHaveText('Decision A')
  await expect(node('b').locator('[data-fallback]')).toHaveText('B')
  const start = await center(port('a', 'no')), end = await center(input('b', 'queue'))
  const invalid = await center(input('b', 'open'))
  const checkEndpoints = async (path: Locator) => {
    const [first, last] = await path.evaluate((el: SVGPathElement) =>
      [0, el.getTotalLength()].map(distance => {
        const { x, y } = el.getPointAtLength(distance).matrixTransform(el.getScreenCTM()!)
        return { x, y }
      }))
    expect(first.x).toBeCloseTo(start.x, 1)
    expect(first.y).toBeCloseTo(start.y, 1)
    expect(last.y).toBeCloseTo(end.y, 1)
    // Leave room for the arrowhead and input circle.
    expect(Math.abs(last.x - end.x)).toBeLessThan(14)
  }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(invalid.x, invalid.y, { steps: 6 })
  await expect(issue).toHaveText('Blocked route')
  await page.mouse.move(end.x, end.y)
  await expect(issue).toHaveCount(0)
  await expect(input('b', 'queue')).toHaveAttribute('aria-pressed', 'true')
  await expect(events).toBeEmpty()
  await checkEndpoints(page.locator('.ec-preview'))
  await page.mouse.up()
  await expect(events).toHaveText('ok-ab/{"sourcePort":"no","targetPort":"queue"}')
  await checkEndpoints(page.locator('.ec-edge[data-edge-id="new-1"] .ec-link'))
})

test('React 按端口对校验重复，点卡片默认第一个输入，兼容仅一侧具名', async ({ page }) => {
  const { port, input, node, events, button } = await ports(page, true)
  await input('b', 'queue').click()
  await expect(node('b')).toHaveAttribute('aria-pressed', 'true')
  await port('a', 'yes').press('Enter')
  await input('b', 'open').press('Space')
  await port('a', 'no').press('Space')
  await node('b').press('Enter')
  await expect(events).toHaveText('select-b parallel-ab custom-ab')
  await port('a', 'hold').click()
  await node('b').click()
  await port('c').press('Enter')
  await input('b', 'stop').press('Enter')
  await port('a', 'yes').click()
  await node('c').click()
  await expect(events).toHaveText('select-b parallel-ab custom-ab ok-ab/{"sourcePort":"hold","targetPort":"open"} ' +
    'ok-cb/{"targetPort":"stop"} ok-ac/{"sourcePort":"yes"}')
  await button('Read only').click()
  await expect(page.locator('[data-port-name]')).toHaveCount(0)
  await expect(page.locator('.ec-link')).toHaveCount(4)
})

test('React 连线键盘提交使用最新规则，拒绝时保留选区并可重新选择', async ({ page }) => {
  const { port, node, button, events, issue } = await ports(page)
  await node('c').press('Enter')
  await port('a').press('Space')
  await node('a').press('Enter')
  await expect(issue).toHaveAttribute('role', 'status')
  await expect(issue).toContainText('另一个节点')
  await expect(node('c')).toHaveAttribute('aria-pressed', 'true')
  await expect(events).toHaveText('select-c self-aa')
  await port('a').press('Enter')
  await expect(issue).toHaveCount(0)
  await button('Custom').click()
  await node('c').press('Space')
  await expect(issue).toHaveText('en/a/c')
  await port('a').press('Enter')
  await node('a').press('Enter')
  await expect(issue).toContainText('different target')
  await node('b').press('Enter')
  await expect(issue).toHaveCount(0)
  await expect(events).toHaveText('select-c self-aa custom-ac self-aa select-b')
})

test('React 端口拖动只预览，松开后才通知拒绝或提交，拖到空白处取消', async ({ page }) => {
  const { port, node, events, issue } = await ports(page)
  const start = await center(port('a')), end = await center(node('b'))
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 6 })
  await expect(page.locator('.ec-preview')).toHaveAttribute('data-invalid', 'true')
  await expect(node('b')).toHaveAttribute('data-invalid', 'true')
  await expect(issue).toContainText('同向连线')
  await expect(events).toBeEmpty()
  await page.mouse.up()
  await expect(events).toHaveText('parallel-ab')
  await expect(page.locator('.ec-preview')).toHaveCount(0)
  await expect(issue).toHaveAttribute('data-code', 'parallel')
  await port('b').dragTo(node('a'))
  await expect(events).toHaveText('parallel-ab cycle-ba')
  await port('b').dragTo(page.locator('.ec-canvas'), { targetPosition: { x: 15, y: 15 } })
  await expect(issue).toHaveCount(0)
  await expect(page.locator('.ec-cancel')).toHaveCount(0)
  await port('b').dragTo(node('c'))
  await expect(events).toHaveText('parallel-ab cycle-ba ok-bc')
  await expect(issue).toHaveCount(0)
})

test('React 拖回起点默认取消，显式启用时才允许拖出自环', async ({ page }) => {
  const { port, node, button, events } = await ports(page)
  await button('Default').click()
  await port('a').dragTo(node('a'))
  await expect(events).toBeEmpty()
  await button('Free').click()
  await port('a').dragTo(node('a'))
  await button('Strict').click()
  await port('a').dragTo(node('a'))
  await expect(events).toHaveText('ok-aa self-aa')
})

test('React 默认允许自环和平行边，取消与切换只读不会提交活动连线', async ({ page }) => {
  const { port, node, button, events } = await ports(page)
  await button('Default').click()
  await port('a').click()
  await node('a').click()
  await port('a').click()
  await node('b').click()
  await port('a').press('Enter')
  await page.keyboard.press('Escape')
  await node('c').click()
  await port('b').click()
  await page.locator('.ec-cancel').click()
  await port('a').click()
  await button('Read only').click()
  await expect(page.locator('.ec-port,.ec-preview,.ec-cancel')).toHaveCount(0)
  await node('b').click()
  await button('Read only').click()
  await node('a').click()
  await expect(events).toHaveText('ok-aa ok-ab select-c select-b select-a')
})

test.describe('React 移动端', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } })
  test('连续轻触相邻的输出和输入可准确区分三个端口', async ({ page }) => {
    const { port, input, events } = await ports(page, true)
    await port('a', 'yes').tap()
    await input('b', 'stop').tap()
    await port('a', 'hold').tap()
    await input('b', 'queue').tap()
    await port('a', 'no').tap()
    await input('b', 'open').tap()
    await expect(events).toHaveText('ok-ab/{"sourcePort":"yes","targetPort":"stop"} ' +
      'ok-ab/{"sourcePort":"hold","targetPort":"queue"} custom-ab')
  })
  test('触摸端口再点目标会校验，拒绝后仍可继续连线', async ({ page }) => {
    const { port, node, events, issue } = await ports(page)
    await port('a').tap()
    await node('b').tap()
    await expect(issue).toBeVisible()
    await port('a').tap()
    await node('c').tap()
    await expect(events).toHaveText('parallel-ab ok-ac')
    await expect(issue).toHaveCount(0)
  })
})
