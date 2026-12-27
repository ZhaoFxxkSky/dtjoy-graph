import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { expect } from '@playwright/test'

export async function workspaceFiles(page) {
  // Continue from inspector's renamed, styled payment node and custom relation.
  const work = page.locator('.dt-play')
  const stage = work.locator('.ec-surface')
  const pay = stage.locator('[data-node-id="pay"]')
  const gateway = stage.locator('[data-node-id="gateway"]')
  const button = name => work.getByRole('button', { name, exact: true })
  const dialog = work.locator('.pg-file-dialog')
  const status = work.locator('.pg-file-status small')
  const draft = work.getByRole('switch', { name: '自动暂存' })
  const editable = work.getByRole('switch', { name: '拖动节点' })
  const name = '支付与风控'
  const filename = name + '.dtjoy.json'
  async function save() {
    await button('保存工作区').click()
    await dialog.getByLabel('文件名').fill(name)
    const [file] = await Promise.all([page.waitForEvent('download'), button('下载工作区').click()])
    assert.equal(file.suggestedFilename(), filename)
    await expect(status).toHaveText('已导出')
    return readFile(await file.path())
  }
  async function restored(transform) {
    await expect(pay).toContainText('支付网关')
    await expect(pay).toHaveAttribute('transform', transform)
    await expect(pay).toHaveAttribute('data-color', '#2875dd')
    await expect(pay).toHaveAttribute('data-shape', 'pill')
    await expect(stage).toContainText('风控校验')
    await expect(stage).toHaveAttribute('data-routing', 'orthogonal')
    await expect(work.locator('.pg-file-status span')).toHaveText(name)
  }

  await button('画布设置').click()
  await editable.click()
  await expect(stage).toHaveAttribute('data-readonly', 'false')
  await button('正交').click()
  const start = await pay.getAttribute('transform')
  await pay.press('ArrowRight')
  await expect(pay).not.toHaveAttribute('transform', start)
  const moved = await pay.getAttribute('transform')
  const bytes = await save()
  const saved = JSON.parse(bytes.toString('utf8'))
  assert.equal(saved.schema, 'dtjoy-graph/workspace-v1')
  assert.equal(saved.nodeStyles.find(s => s.id === 'pay').color, '#2875dd')
  const point = saved.positions.find(p => p.id === 'pay')
  assert.equal('translate(' + point.x + ' ' + point.y + ')', moved)

  await button('服务部署').click()
  await button('曲线').click()
  await editable.click()
  await button('打开工作区').click()
  const choose = buffer => dialog.locator('input[type=file]').setInputFiles({ name: filename, mimeType: 'application/json', buffer })
  const preview = dialog.locator('.pg-file-preview')
  await choose(bytes)
  await expect(preview).toContainText('7 个节点 · 6 条关系')
  await expect(preview.locator('rect[fill="#2875dd"]')).toHaveCount(1)
  await expect(gateway).toHaveCount(1)
  await choose(Buffer.from(JSON.stringify({ ...saved, positions: [{ id: 'missing', x: 0, y: 0 }] })))
  await expect(dialog.getByRole('alert')).toContainText('不存在')
  await expect(preview).toHaveCount(0)
  await expect(button('确认打开')).toBeDisabled()
  await expect(gateway).toHaveCount(1)
  await expect(pay).toHaveCount(0)
  await choose(bytes)
  await expect(preview).toContainText('正交')
  await button('确认打开').click()
  await expect(status).toHaveText('已打开')
  await expect(stage).toHaveAttribute('data-readonly', 'true')
  await restored(moved)
  await button('撤销').click()
  await expect(gateway).toHaveCount(1)
  await expect(stage).toHaveAttribute('data-routing', 'curve')
  await button('重做').click()
  await restored(moved)
  await page.keyboard.press('Control+s')
  await expect(dialog.getByLabel('文件名')).toHaveValue(name)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+o')
  await expect(button('确认打开')).toBeDisabled()
  await button('取消').click()
  assert.deepEqual(JSON.parse((await save()).toString('utf8')), saved)

  await editable.click()
  await expect(draft).toHaveAttribute('aria-checked', 'false')
  await draft.click()
  await expect(draft).toHaveAttribute('aria-checked', 'true')
  await pay.press('ArrowDown')
  await expect(pay).not.toHaveAttribute('transform', moved)
  const latest = await pay.getAttribute('transform')
  await page.reload()
  await expect(status).toHaveText('已恢复草稿')
  await expect(draft).toHaveAttribute('aria-checked', 'true')
  await restored(latest)
  await draft.click()
  await button('关闭并清除').click()
  await expect(draft).toHaveAttribute('aria-checked', 'false')
  await restored(latest)
  await page.reload()
  await expect(status).toHaveText('未修改')
  await expect(pay).toContainText('支付服务')
  await expect(stage.locator('.ec-node')).toHaveCount(6)
  await expect(draft).toHaveAttribute('aria-checked', 'false')

  // Exercise recovery in the disposable browser context, leaving other storage keys intact.
  if (page.viewportSize().width > 700) {
    const key = 'dtjoy-graph:draft:v1:' + new URL(page.url()).pathname
    const issue = work.locator('.pg-draft-issue')
    await page.evaluate(key => sessionStorage.setItem(key, '{'), key)
    await page.reload()
    await expect(issue).toContainText('草稿无法读取')
    await expect(pay).toContainText('支付服务')
    await button('清除草稿').click()
    await button('关闭并清除').click()
    await expect(issue).toHaveCount(0)
    await page.evaluate(key => {
      const write = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (this === sessionStorage && name === key) {
          Storage.prototype.setItem = write
          throw new DOMException('Storage full', 'QuotaExceededError')
        }
        return write.call(this, name, value)
      }
    }, key)
    await draft.click()
    await expect(issue).toContainText('暂存失败')
    await expect(draft).toHaveAttribute('aria-checked', 'false')
    await button('重试暂存').click()
    await expect(draft).toHaveAttribute('aria-checked', 'true')
    await page.evaluate(key => {
      const remove = Storage.prototype.removeItem
      Storage.prototype.removeItem = function (name) {
        if (this === sessionStorage && name === key) {
          Storage.prototype.removeItem = remove
          throw new DOMException('Access denied', 'SecurityError')
        }
        return remove.call(this, name)
      }
    }, key)
    await draft.click()
    await button('关闭并清除').click()
    await expect(issue).toContainText('清除失败')
    const lastDraft = await page.evaluate(key => sessionStorage.getItem(key), key)
    assert.ok(lastDraft)
    await button('网格').click()
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), key), lastDraft)
    await button('重试清除').click()
    await expect(draft).toHaveAttribute('aria-checked', 'false')
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), key), null)
  }
}
