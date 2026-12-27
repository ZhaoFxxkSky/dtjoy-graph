import { expect, test } from '@playwright/test'

async function openStory(page: import('@playwright/test').Page, url = '/?lang=zh') {
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(url)
  await expect(page.locator('.story.is-ready')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(1)
  return errors
}

async function nodeScreenPoint(page: import('@playwright/test').Page, index = 0) {
  return page.evaluate((i) => {
    const s = (window as unknown as { strata: any }).strata
    const r = s.core.renderer
    const v = r.rig.camera.position.clone().set(r.world[i * 3], r.world[i * 3 + 1], r.world[i * 3 + 2]).project(r.rig.camera)
    return { x: (v.x * 0.5 + 0.5) * r.width, y: (1 - (v.y * 0.5 + 0.5)) * r.height }
  }, index)
}

test('桌面长页：滚动、四个章节和现有面板都能连续使用', async ({ page }) => {
  const errors = await openStory(page)
  await expect(page.getByRole('tab', { name: '全景', exact: true })).toHaveAttribute('aria-selected', 'true')
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(3600)

  const distance = () => page.evaluate(() => {
    const s = (window as unknown as { strata: { view: { camera: { position: [number, number, number] } } } }).strata
    return Math.hypot(...s.view.camera.position)
  })
  const beforeZoom = await distance()
  await page.mouse.move(700, 420)
  await page.mouse.wheel(0, -240)
  await expect.poll(distance).not.toBe(beforeZoom)
  expect(await page.evaluate(() => scrollY)).toBe(0)

  await page.locator('.chapter[data-active="true"] .chapter-card').hover()
  await page.mouse.wheel(0, 550)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)

  await page.getByRole('tab', { name: '路径', exact: true }).click()
  await expect(page.locator('#mode-tab-path')).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => page.locator('#chapter-path').evaluate((el) => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(3)
  const question = page.locator('.chapter[data-active="true"] .kgs-path-question').first()
  await question.click()
  await expect(question).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('.chapter[data-active="true"] .kgs-steps')).toBeVisible()

  await page.getByRole('tab', { name: '变化', exact: true }).click()
  await expect(page.locator('.chapter[data-active="true"] .kgs-diff')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('tab', { name: '审计', exact: true }).click()
  await expect(page.locator('.chapter[data-active="true"] .kgs-audit')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('tab', { name: '全景', exact: true }).click()
  await expect(page.locator('#mode-tab-panorama')).toHaveAttribute('aria-selected', 'true')

  await page.getByRole('button', { name: '亮色', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  expect(errors).toEqual([])
})

test('树方向变体：LR / TB 与全图 / 分层可以独立组合', async ({ page }) => {
  const errors = await openStory(page)
  await page.getByRole('button', { name: '树形', exact: true }).click()
  await page.getByRole('button', { name: 'LR', exact: true }).click()
  await page.getByRole('button', { name: '全图', exact: true }).click()
  const orientation = () => page.evaluate(() => {
    const s = (window as unknown as { strata: { core: { options: { layoutSpec?: { tree?: { orientation?: string } } }; model: { layout: { flat?: boolean } } } } }).strata
    return { orientation: s.core.options.layoutSpec?.tree?.orientation, flat: !!s.core.model.layout.flat }
  })
  await expect.poll(orientation).toEqual({ orientation: 'left-right', flat: true })
  await page.getByRole('button', { name: '分层', exact: true }).click()
  await expect.poll(orientation).toEqual({ orientation: 'left-right', flat: false })
  await page.getByRole('button', { name: 'TB', exact: true }).click()
  await expect.poll(orientation).toEqual({ orientation: 'top-bottom', flat: false })
  await page.getByRole('button', { name: '并排', exact: true }).click()
  await expect.poll(orientation).toEqual({ orientation: 'top-bottom', flat: false })
  await expect.poll(() => page.evaluate(() => {
    const s = (window as unknown as { strata: { core: { model: { layout: { frames?: { offset?: { x: number; z: number } }[] } } } } }).strata
    return s.core.model.layout.frames?.every((f) => f.offset && Number.isFinite(f.offset.x) && Number.isFinite(f.offset.z))
  })).toBe(true)
  expect(errors).toEqual([])
})

test('DAG 层次：依赖数据的 LR、TB 和并排布局都可切换', async ({ page }) => {
  const errors = await openStory(page, '/?lang=zh&data=dependency')
  await page.getByRole('button', { name: '层次', exact: true }).click()
  await page.getByRole('button', { name: 'LR', exact: true }).click()
  await page.getByRole('button', { name: '全图', exact: true }).click()
  const state = () => page.evaluate(() => {
    const s = (window as unknown as { strata: { core: { options: { layoutSpec?: { hierarchy?: { orientation?: string } } }; model: { layout: { flat?: boolean; frames?: { offset?: { x: number } }[] } } } } }).strata
    return { orientation: s.core.options.layoutSpec?.hierarchy?.orientation, flat: !!s.core.model.layout.flat, side: !!s.core.model.layout.frames?.every((f) => f.offset) }
  })
  await expect.poll(state).toEqual({ orientation: 'left-right', flat: true, side: false })
  await page.getByRole('button', { name: 'TB', exact: true }).click()
  await expect.poll(state).toEqual({ orientation: 'top-bottom', flat: true, side: false })
  await page.getByRole('button', { name: '并排', exact: true }).click()
  await expect.poll(state).toEqual({ orientation: 'top-bottom', flat: false, side: true })
  expect(errors).toEqual([])
})

test('拖拽节点：节点屏幕位置跟随鼠标目标像素', async ({ page }) => {
  const errors = await openStory(page)
  await expect.poll(() => page.evaluate(() => {
    const s = (window as unknown as { strata: any }).strata
    return !s.core.morph && !!s.core.looks
  })).toBe(true)
  const index = await page.evaluate(() => {
    const s = (window as unknown as { strata: any }).strata
    return s.core.model.base.nodes.findIndex((n: { id: string }) => n.id === 's:gongsunzan')
  })
  expect(index).toBeGreaterThanOrEqual(0)
  const start = await nodeScreenPoint(page, index)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 100, start.y + 45, { steps: 12 })
  await page.mouse.up()
  await page.waitForTimeout(250)
  const end = await nodeScreenPoint(page, index)
  expect(Math.abs(end.x - (start.x + 100))).toBeLessThan(2)
  expect(Math.abs(end.y - (start.y + 45))).toBeLessThan(2)
  expect(errors).toEqual([])
})

test('层展开与合拢：目标层放大、其他层退开并可恢复', async ({ page }) => {
  const errors = await openStory(page)
  await page.getByRole('button', { name: '并排', exact: true }).click()
  await page.locator('.kgs-layer-main').filter({ hasText: '人物' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { strata: any }).strata.core.expandedLayer)).toBe(2)
  await expect.poll(() => page.evaluate(() => (window as unknown as { strata: any }).strata.core.renderer.offsetScale)).toBeGreaterThan(1.2)
  await page.locator('.kgs-layer-main').filter({ hasText: '人物' }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { strata: any }).strata.core.expandedLayer)).toBeNull()
  await expect.poll(() => page.evaluate(() => (window as unknown as { strata: any }).strata.core.renderer.offsetScale)).toBeLessThan(1.05)
  expect(errors).toEqual([])
})

test('分组布局：预览可直接切换并生成分组边界', async ({ page }) => {
  const errors = await openStory(page)
  await page.getByRole('button', { name: '网格', exact: true }).click()
  await page.getByRole('button', { name: '分组', exact: true }).click()
  await expect.poll(() => page.evaluate(() => {
    const s = (window as unknown as { strata: any }).strata
    return { scope: s.core.options.layoutSpec?.scope, flat: !!s.core.model.layout.flat }
  })).toEqual({ scope: 'groups', flat: false })
  expect(await page.evaluate(() => (window as unknown as { strata: any }).strata.core.model.layout.groupFrames?.length ?? 0)).toBeGreaterThan(0)
  expect(errors).toEqual([])
})

test('多级分组：父子组独立收起，外层展开后保留内层聚合', async ({ page }) => {
  const errors = await openStory(page, '/?lang=zh&data=dependency')
  await page.getByRole('button', { name: '网格', exact: true }).click()
  await page.getByRole('button', { name: '分组', exact: true }).click()
  const state = () => page.evaluate(() => {
    const s = (window as unknown as { strata: any }).strata
    return { collapsed: s.collapsedGroups, nodes: s.core.model.base.nodes.map((n: { id: string }) => n.id) }
  })

  await page.getByRole('button', { name: '业务链路', exact: true }).click()
  await expect.poll(state).toMatchObject({ collapsed: ['domain/operations'] })
  expect((await state()).nodes).toEqual(expect.arrayContaining(['__group:service:domain/operations', '__group:table:domain/operations', 'analytics']))
  await expect(page.locator('.kgs-layer-main').filter({ hasText: '服务' })).toContainText('6')

  await page.getByRole('button', { name: '服务全景', exact: true }).click()
  await expect.poll(state).toMatchObject({ collapsed: ['domain/operations', 'domain/all'] })
  expect((await state()).nodes).toEqual(expect.arrayContaining(['__group:service:domain/all', '__group:table:domain/all']))
  expect((await state()).nodes.some((id: string) => id.includes(':domain/operations'))).toBe(false)

  await page.getByRole('button', { name: '服务全景', exact: true }).click()
  await expect.poll(state).toMatchObject({ collapsed: ['domain/operations'] })
  expect((await state()).nodes).toEqual(expect.arrayContaining(['__group:service:domain/operations', '__group:table:domain/operations', 'analytics']))
  expect((await state()).nodes.some((id: string) => id.includes(':domain/all'))).toBe(false)

  await page.getByRole('button', { name: '业务链路', exact: true }).click()
  await expect.poll(state).toMatchObject({ collapsed: [] })
  expect((await state()).nodes).toEqual(expect.arrayContaining(['gateway', 'order', 'analytics']))
  expect(errors).toEqual([])
})

test.describe('手机布局', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('章节卡片与图层抽屉不溢出，原有控件仍可操作', async ({ page }) => {
    const errors = await openStory(page)
    await page.getByRole('button', { name: '布局与图层', exact: true }).click()
    await expect(page.locator('.layers[data-open="true"] .layers-body')).toBeVisible()
    await page.getByRole('button', { name: '网格', exact: true }).click()
    await expect(page.getByRole('button', { name: '网格', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const flat = () => page.evaluate(() => {
      const s = (window as unknown as { strata: { core: { model: { layout: { flat?: boolean } } } } }).strata
      return !!s.core.model.layout.flat
    })
    await page.getByRole('button', { name: '分层', exact: true }).click()
    await expect.poll(flat).toBe(false)
    await page.getByRole('button', { name: '全图', exact: true }).click()
    await expect.poll(flat).toBe(true)
    await page.getByRole('button', { name: '布局与图层', exact: true }).click()
    await page.getByRole('tab', { name: '路径', exact: true }).click()
    await expect(page.locator('#mode-tab-path')).toHaveAttribute('aria-selected', 'true')
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    expect(errors).toEqual([])
  })
})

test.describe('减少动态效果', () => {
  test.use({ reducedMotion: 'reduce' })

  test('支付表影响：切换前后版本，在对应的图上回放依赖，关闭后回到原图', async ({ page }) => {
    const errors = await openStory(page, '/?lang=zh&data=dependency&worker=1')
    await page.getByRole('button', { name: '查看支付表影响' }).click()
    const panel = page.getByRole('region', { name: '支付表影响' })
    await expect(panel).toContainText('5 → 6')
    await expect(panel).toContainText('新增发票服务')
    const live = () => page.evaluate(() => {
      const { strata, strataPath } = window as unknown as {
        strata: { data: { nodes: { id: string }[] } }
        strataPath: { ids: string[] | null }
      }
      return { invoice: strata.data.nodes.some((node) => node.id === 'invoice'), path: strataPath.ids }
    })
    await expect.poll(live).toEqual({ invoice: true, path: ['invoice', 'payments'] })
    await panel.getByRole('button', { name: '销售看板' }).click()
    await expect(panel).toContainText('销售看板 → 账单 → payments')
    await panel.getByRole('button', { name: /变更前/ }).click()
    await expect.poll(live).toEqual({ invoice: false, path: ['sales_dashboard', 'billing', 'payments'] })
    await expect(panel.getByRole('button', { name: /发票/ })).toHaveCount(0)
    await panel.getByRole('button', { name: /变更后/ }).click()
    await panel.getByRole('button', { name: /发票/ }).click()
    await expect.poll(live).toEqual({ invoice: true, path: ['invoice', 'payments'] })
    await panel.getByRole('button', { name: '关闭' }).click()
    await expect.poll(live).toEqual({ invoice: false, path: null })
    await expect(page.locator('.chapter[data-active="true"] .kgs-path-question').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('真实 Worker 首次布局时切换章节，只打开最后一次选择的审计，恢复视图同步图例', async ({ page }) => {
    let resume!: () => void
    const paused = new Promise<void>((resolve) => { resume = resolve })
    await page.context().route(/\/layout\/worker\.ts(?:\?|$)/, async (route) => {
      await paused
      await route.continue()
    })
    const errors = await openStory(page, '/?lang=zh&data=dependency&worker=1')
    const tab = (name: string) => page.getByRole('tab', { name, exact: true })
    try {
      await expect(page.locator('[data-layout="pending"]')).toBeVisible()
      await tab('变化').click()
      await tab('审计').click()
      await expect(page.locator('.kgs-audit')).toHaveCount(0)
    } finally {
      resume()
    }
    await expect(page.locator('.kgs-audit')).toBeVisible()
    await expect(tab('审计')).toHaveAttribute('aria-selected', 'true')
    expect(await page.evaluate(() => (window as unknown as { strata: { layoutInfo: { worker: boolean } } }).strata.layoutInfo.worker)).toBe(true)
    await tab('全景').click()
    await page.getByRole('button', { name: '层次', exact: true }).click()
    await page.getByRole('button', { name: '并排', exact: true }).click()
    const group = page.getByRole('button', { name: '业务链路', exact: true })
    await group.click()
    await expect(group).toHaveAttribute('aria-pressed', 'true')
    await page.evaluate(() => (window as unknown as { strata: { setView: (v: { collapsedGroups: string[] }) => void } }).strata.setView({ collapsedGroups: [] }))
    await expect(group).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.kgs-layer-main').filter({ hasText: '服务' })).toContainText('13')
    expect(errors).toEqual([])
  })

  test('压力图使用自己的路径，禁用无数据的对比，键盘导航跳过禁用项', async ({ page }) => {
    const errors = await openStory(page, '/?lang=zh&stress=300&layout=grid')
    const diff = page.getByRole('tab', { name: '变化', exact: true })
    await expect(diff).toBeDisabled()
    await expect(page.getByText('合成数据只有一个版本，无法比较变化。')).toBeVisible()
    const path = page.getByRole('tab', { name: '路径', exact: true })
    await path.click()
    await page.getByRole('button', { name: /合成路径 1/ }).click()
    await expect(page.locator('.kgs-steps')).toContainText('本体')
    await expect(page.locator('.kgs-steps')).toContainText('tbl_')
    await expect(page.locator('.kgs-step.kgs-lit')).not.toHaveCount(0)
    const reached = await page.locator('.kgs-step.kgs-lit').count()
    await page.evaluate(() => {
      const { strata } = window as unknown as { strata: import('dtjoy-graph').Strata }
      const table = strata.data!.relations.find(edge => edge.type === 'maps-to')!.target
      strata.updateNodeLabels({ [table]: 'live_table' })
    })
    await expect(page.locator('.kgs-steps')).toContainText('live_table')
    await expect(page.locator('.kgs-step.kgs-lit')).toHaveCount(reached)
    await path.press('ArrowRight')
    await expect(page.getByRole('tab', { name: '审计', exact: true })).toBeFocused()
    await expect(page.locator('.kgs-audit')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('系统偏好同时作用于 CSS 和引擎', async ({ page }) => {
    const errors = await openStory(page)
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
    expect(await page.evaluate(() => (window as unknown as { strata: { reducedMotion: boolean } }).strata.reducedMotion)).toBe(true)
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0)
    await page.getByRole('tab', { name: '路径', exact: true }).click()
    await expect(page.locator('#mode-tab-path')).toHaveAttribute('aria-selected', 'true')
    expect(errors).toEqual([])
  })
})
