import { describe, expect, it, vi } from 'vitest'
import {
  copyWorkspaceSelection, createGraphWorkspace, createWorkspaceNodeCatalog, readGraphWorkspace,
  workspaceBusinessCard, type NodeSpec, type StrataData, type WorkspaceBusinessCard, type WorkspaceNodeStyle,
} from '../packages/core/src/headless'
import { workspaceBusinessCard as bindingCard, workspaceBusinessText } from '../packages/core/src/bindings/workspace'

const node: NodeSpec = { id: 'payments', layer: 'api', label: '支付' }
const data: StrataData = {
  version: 2, layers: [{ id: 'api', name: '业务' }], nodes: [node], relations: [],
}
const business: WorkspaceNodeStyle = {
  template: 'business', statusKey: 'service.state', metricKey: 'latency', metricLabel: 'P99 (ms)',
  color: '#00836c', shape: 'round', icon: 'service',
}
const sample = (style: WorkspaceNodeStyle) => ({
  type: 'billing.api', label: '计费', style, attrs: { 'service.state': '正常', latency: 0 },
})
const missing: WorkspaceBusinessCard = { status: '—', tone: 'neutral', metricLabel: 'Metric', metricValue: '—' }

describe('workspaceBusinessText', () => {
  it('returns the estimated width for short values and reserves space when truncating', () => {
    expect(workspaceBusinessText('Metric', 10, 31)).toEqual({ text: 'Metric', width: 31 })
    expect(workspaceBusinessText('Healthy', 10, 38)).toEqual({ text: 'Healthy', width: 37 })
    expect(workspaceBusinessText('warning', 10, 38)).toEqual({ text: 'warning', width: 38 })
    expect(workspaceBusinessText('12345', 10, 30)).toEqual({ text: '12345', width: 30 })
    expect(workspaceBusinessText('支付服务', 10, 30)).toEqual({ text: '支付…', width: 30 })
    expect(workspaceBusinessText('📈UV增长', 10, 20)).toEqual({ text: '📈…', width: 20 })
    expect(workspaceBusinessText('服务', 10, 10)).toEqual({ text: '…', width: 10 })
    expect(workspaceBusinessText('服务', 10, 9)).toEqual({ text: '', width: 0 })
  })

  it('handles empty text, invalid dimensions and long labels without overflowing the allotted space', () => {
    expect(workspaceBusinessText('', 13, 50)).toEqual({ text: '', width: 0 })
    for (const n of [0, -1, NaN, Infinity]) {
      expect(workspaceBusinessText('a', n, 20)).toEqual({ text: '', width: 0 })
      expect(workspaceBusinessText('a', 10, n)).toEqual({ text: '', width: 0 })
    }
    expect(workspaceBusinessText('W'.repeat(20_000), 10, 30)).toEqual({ text: 'WW…', width: 30 })
    expect(workspaceBusinessText('12', 10, 11.9)).toEqual({ text: '…', width: 11.9 })
  })
})

describe('workspaceBusinessCard', () => {
  it('uses the same helper in both public entries, with localized defaults and no data mutation', () => {
    expect(bindingCard).toBe(workspaceBusinessCard)
    expect(workspaceBusinessCard(node, {})).toStrictEqual(missing)
    expect(bindingCard(node, { template: 'business' }, 'zh-CN')).toStrictEqual({ ...missing, metricLabel: '指标' })
    const attrs = Object.freeze({ status: '成功', metric: false, 'service.state': '告警', latency: 0 })
    const original = Object.freeze({ ...node, attrs })
    expect(workspaceBusinessCard(original, {})).toEqual({
      status: '成功', tone: 'success', metricLabel: 'Metric', metricValue: 'false',
    })
    expect(workspaceBusinessCard(original, Object.freeze({ ...business }), 'zh-CN')).toEqual({
      status: '告警', tone: 'warning', metricLabel: 'P99 (ms)', metricValue: '0',
    })
  })

  it('keeps the original status text and matches only complete status names', () => {
    const cases = {
      success: ['正常', '在线', '运行中', 'Success', '  HEALTHY  ', 'up', true],
      warning: ['告警', '维护中', '警告', 'WARNING', 'DEGRADED', 'Maintenance'],
      danger: ['异常', '离线', '故障', 'Error', 'offline', 'critical', false],
      neutral: ['unknown', 'not healthy', '上线中', '正常待复核', 0, -123.4],
    }
    for (const [tone, values] of Object.entries(cases)) {
      for (const value of values) {
        expect(workspaceBusinessCard({ ...node, attrs: { status: value, metric: value } }, {}))
          .toEqual({ status: String(value), tone, metricLabel: 'Metric', metricValue: String(value) })
      }
    }
  })

  it('does not coerce objects, arrays or non-finite numbers into display strings', () => {
    const coerce = vi.fn(() => { throw new Error('unexpected conversion') })
    for (const value of [undefined, null, '', '  ', [], ['online'], NaN, Infinity, -Infinity, 1n,
      Symbol('offline'), { toString: coerce, valueOf: coerce }, coerce]) {
      const attrs = { status: value, metric: value } as NodeSpec['attrs']
      expect(workspaceBusinessCard({ ...node, attrs }, {})).toStrictEqual(missing)
    }
    expect(coerce).not.toHaveBeenCalled()
    for (const metric of [Number.MIN_VALUE, Number.MAX_VALUE, -0, '0.00%', '12345678901234567890']) {
      expect(workspaceBusinessCard({ ...node, attrs: { metric } }, {}).metricValue).toBe(String(metric))
    }
  })

  it('reads only own data properties, never getters, inherited values or nested paths', () => {
    const get = vi.fn(() => { throw new Error('unexpected getter') })
    const attrs = Object.create({ status: 'ok', metric: 7 })
    expect(workspaceBusinessCard({ ...node, attrs }, {})).toStrictEqual(missing)
    Object.defineProperties(attrs, { status: { get }, metric: { get } })
    expect(workspaceBusinessCard({ ...node, attrs }, {})).toStrictEqual(missing)
    const guardedNode = Object.defineProperty({ ...node }, 'attrs', { get })
    const guardedStyle = Object.defineProperties({}, { statusKey: { get }, metricKey: { get }, metricLabel: { get } })
    expect(workspaceBusinessCard(guardedNode, guardedStyle)).toStrictEqual(missing)
    expect(workspaceBusinessCard({ ...node, attrs: { service: { state: 'ok' } } }, business).status).toBe('—')
    expect(get).not.toHaveBeenCalled()
    const literal = JSON.parse('{"__proto__":"正常","constructor":99}')
    expect(workspaceBusinessCard({ ...node, attrs: literal }, { statusKey: '__proto__', metricKey: 'constructor' }))
      .toEqual({ status: '正常', tone: 'success', metricLabel: 'Metric', metricValue: '99' })
  })
})

describe('business card style fields', () => {
  it('round-trips business styles and leaves earlier v1 files unchanged', () => {
    const style = { ...business, statusKey: ' service.state ', metricKey: ' latency ', metricLabel: ' P99 (ms) ' }
    const view = { nodeStyles: new Map([[node.id, style]]) }
    const file = createGraphWorkspace(data, view)
    expect(file.schema).toBe('dtjoy-graph/workspace-v1')
    expect(file.nodeStyles).toStrictEqual([{ id: node.id, ...business }])
    const restored = readGraphWorkspace(JSON.parse(JSON.stringify(file)))
    expect(restored.view.nodeStyles.get(node.id)).toStrictEqual(business)
    expect(createGraphWorkspace(restored.data, restored.view)).toStrictEqual(file)
    expect(style.statusKey).toBe(' service.state ')

    for (const template of ['detail', 'compact', 'card'] as const) {
      const existing = { ...file, nodeStyles: [{ id: node.id, template }] }
      const { data, view } = readGraphWorkspace(existing)
      expect(createGraphWorkspace(data, view)).toStrictEqual(existing)
    }
  })

  it('copies the complete style into independent catalog entries and duplicated nodes', () => {
    const item = sample({ ...business })
    const template = createWorkspaceNodeCatalog([item]).at(-1)!
    expect(template.style).toEqual(business)
    expect(workspaceBusinessCard({ ...node, attrs: template.attrs }, template.style)).toStrictEqual({
      status: '正常', tone: 'success', metricLabel: 'P99 (ms)', metricValue: '0',
    })
    const view = { nodeStyles: new Map([[node.id, template.style]]), positions: new Map() }
    const copy = copyWorkspaceSelection(data, view, [node.id])
    const cloned = copy.view.nodeStyles.get(copy.ids[0])!
    expect(cloned).toStrictEqual(business)
    cloned.metricKey = 'other'
    expect(template.style.metricKey).toBe('latency')
    template.style.metricLabel = 'cost'
    expect(item.style.metricLabel).toBe('P99 (ms)')
  })

  it('applies identical limits in both workspace directions and custom templates', () => {
    const file = createGraphWorkspace(data)
    for (const key of ['statusKey', 'metricKey', 'metricLabel'] as const) {
      const limit = key === 'metricLabel' ? 12 : 64
      const boundary = '字'.repeat(limit)
      const allowed = { ...business, [key]: boundary }
      expect(createWorkspaceNodeCatalog([sample(allowed)]).at(-1)!.style).toStrictEqual(allowed)
      const result = readGraphWorkspace({ ...file, nodeStyles: [{ id: node.id, ...allowed }] })
      expect(result.view.nodeStyles.get(node.id)).toStrictEqual(allowed)
      for (const value of ['', '  ', boundary + '字', 'line\nbreak', '\tkey', 'a\0b', 'a\u007fb', 'a\u0085b', false, 0, null, {}, []]) {
        const style = { ...business, [key]: value } as WorkspaceNodeStyle
        expect(() => createGraphWorkspace(data, { nodeStyles: new Map([[node.id, style]]) })).toThrow(TypeError)
        expect(() => readGraphWorkspace({ ...file, nodeStyles: [{ id: node.id, ...style }] })).toThrow(TypeError)
        expect(() => createWorkspaceNodeCatalog([sample(style)])).toThrow(TypeError)
      }
      const get = vi.fn(() => 'metric')
      const style = Object.defineProperty({ ...business }, key, { enumerable: true, get })
      expect(() => createGraphWorkspace(data, { nodeStyles: new Map([[node.id, style]]) })).toThrow(TypeError)
      expect(() => createWorkspaceNodeCatalog([sample(style)])).toThrow(TypeError)
      expect(get).not.toHaveBeenCalled()
    }
  })
})
