import { expect, test } from '@playwright/test'
import type { RippleApi, Strata } from 'dtjoy-graph'
import type { PathApi } from 'dtjoy-graph/path'
import type { DiffApi } from 'dtjoy-graph/diff'
import type { Core } from '../packages/core/src/engine/core'

type Debug = Window & { strata: Strata; strataRipple: RippleApi; strataPath: PathApi; strataDiff: DiffApi }
const demo = '/?lang=zh&data=dependency&layers=3&layout=force'
test.use({ reducedMotion: 'no-preference' })

test('入场和扩散有中间帧，结束后保持节点位置、选择和原图', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(demo + '&motion=demo')
  await expect(page.getByRole('button', { name: '停止扩散' })).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: '停止扩散' }).click()
  await expect(page.getByRole('button', { name: '关系扩散' })).toBeVisible()
  const result = await page.evaluate(async () => {
    const { strata: s, strataRipple: wave } = window as unknown as Debug
    const core = (s as unknown as { core: Core }).core
    const data = s.data
    s.select('payment')
    const nextFrame = () => new Promise<void>(resolve => {
      const off = s.on('tick', () => { off(); resolve() })
    })
    const target = core.model!.layout.nodes
    const atRest = () => core.model!.base.nodes.every(({ id }, i) => {
      const p = target.get(id)!
      const n = core.looks!.nodes[i]
      return p.x === n.x && p.z === n.z
    })
    const started = s.replayEntrance(0.65)
    let moved = false, partial = false, light = false
    while (s.transitioning) {
      await nextFrame()
      moved ||= !atRest()
      partial ||= core.looks!.edges.some(e => e.visible && e.progress > 0 && e.progress < 1)
    }
    const played = wave.play('payment', { duration: 0.85 })
    while (wave.playing) {
      await nextFrame()
      light ||= core.looks!.extra.marks.some(e => e.progress > 0 && e.progress < 1 && e.alpha > 0)
    }
    return { started, moved, partial, played, light, settled: atRest(), marks: core.looks!.extra.marks.length,
      selected: s.selected, same: s.data === data }
  })
  expect(result).toEqual({ started: true, moved: true, partial: true, played: true, light: true,
    settled: true, marks: 0, selected: 'payment', same: true })
  expect(errors).toEqual([])
})

test('动效开关、系统偏好及播放中断同步作用于图、路径与比较', async ({ page }) => {
  await page.goto(demo + '&motion=off')
  const toggle = page.getByRole('switch', { name: '动效', exact: true })
  await expect(toggle).not.toBeChecked()
  const replay = page.getByRole('button', { name: '重播入场' })
  await expect(replay).toBeDisabled()
  await toggle.click()
  await replay.click()
  await expect(replay).toHaveAttribute('data-active', 'true')
  await page.evaluate(() => {
    const { strata: s, strataRipple: wave, strataPath: path } = window as unknown as Debug
    s.replayEntrance(12)
    path.play(['order', 'payment', 'payments'])
    wave.play('order', { duration: 15 })
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByRole('switch', { name: '系统已减少动态效果' })).toBeDisabled()
  expect(await page.evaluate(() => {
    const { strata: s, strataRipple: wave, strataPath: path } = window as unknown as Debug
    s.setMotion(true)
    return [s.transitioning, s.reducedMotion, wave.playing, wave.play('payment'), s.replayEntrance(), path.progress.reached]
  })).toEqual([false, true, false, false, false, 3])
  await page.getByRole('tab', { name: '变化' }).click()
  await page.waitForFunction(() => (window as unknown as Debug).strataDiff.active)
  expect(await page.evaluate(() => {
    const { strataDiff: diff } = window as unknown as Debug
    diff.play(true)
    return [diff.playing, diff.view?.t === diff.current?.duration]
  })).toEqual([false, true])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(toggle).toBeChecked()
  await page.evaluate(() => (window as unknown as Debug).strataDiff.play(true))
  await toggle.click()
  expect(await page.evaluate(() => (window as unknown as Debug).strataDiff.playing)).toBe(false)
})

test('窄屏中英文控制区互不遮挡，导入页子图也可播放', async ({ page }) => {
  for (const [width, lang] of [[320, 'en'], [390, 'zh']] as const) {
    await page.setViewportSize({ width, height: 780 })
    await page.goto(demo.replace('lang=zh', 'lang=' + lang))
    await expect(page.locator('.motion-controls')).toBeVisible()
    const [left, middle, right] = await page.evaluate(() =>
      ['.layers-toggle', '.motion-controls', '.cams'].map(k => document.querySelector(k)!.getBoundingClientRect().toJSON()))
    expect(left.right).toBeLessThan(middle.left)
    expect(middle.right).toBeLessThan(right.left)
  }
  await page.goto('/?lang=zh&view=explore')
  const trace = page.getByRole('button', { name: '关系扩散' })
  await trace.click()
  await page.getByRole('button', { name: '停止扩散' }).click()
  await expect(trace).toBeVisible()
})
