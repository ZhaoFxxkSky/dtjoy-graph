import { StrictMode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { WorkspaceCanvas, type WorkspaceNodeRenderProps } from '../packages/react/src/workspace'
import type { StrataData } from '../packages/core/src/types'
import type { WorkspaceView } from '../packages/core/src/workspace'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'api', name: { en: 'Services', 'zh-CN': '服务' } }],
  nodes: [
    { id: 'a', label: { en: 'Shop', 'zh-CN': '商城' }, layer: 'api' },
    { id: 'b', label: 'Pay', layer: 'api' },
  ],
  relations: [{ id: 'request', source: 'a', target: 'b', type: 'calls' }],
}

describe('WorkspaceCanvas', () => {
  it('routes smart lanes around a third card and uses the same geometry for hit testing', () => {
    const graph: StrataData = {
      ...data, nodes: [...data.nodes, { id: 'cache', layer: 'api', label: 'Cache' }],
      relations: [...data.relations, { ...data.relations[0], id: 'retry' }],
    }
    const view: WorkspaceView = {
      positions: new Map([['a', { x: 0, y: 0 }], ['cache', { x: 240, y: 0 }], ['b', { x: 480, y: 0 }]]),
      nodeStyles: new Map([['cache', { template: 'detail' }]]), routing: 'smart',
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={graph} view={view} />)
    const paths = (name: string) => [...html.matchAll(new RegExp('class="ec-' + name + '" d="([^"]+)"', 'g'))].map(m => m[1])
    const edges = paths('link')
    expect(new Set(edges).size).toBe(2)
    expect(edges.every(d => d.includes('Q'))).toBe(true)
    expect(paths('hit')).toEqual(edges)
    expect(html.match(/data-routing="smart"/g)).toHaveLength(2)
    expect(html).not.toMatch(/data-blocked="true"|Route blocked/)
  })

  it.each([['en', 'Route blocked'], ['zh-CN', '路线受阻']] as const)('announces blocked smart routes in %s', (locale, text) => {
    const view: WorkspaceView = {
      positions: new Map([['a', { x: 20, y: 20 }], ['b', { x: 20, y: 20 }]]),
      nodeStyles: new Map(), routing: 'orthogonal',
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={data} view={view} locale={locale} routing="smart" />)
    expect(html).toContain('data-routing="smart" data-blocked="true"')
    expect(html).toContain(' → Pay · ' + text + '"')
    expect(html).toContain(' → Pay · ' + text + '</title>')
    expect(renderToStaticMarkup(<WorkspaceCanvas data={data} view={view} locale={locale} />)).not.toContain(text)
  })

  it('keeps intentionally stacked cards in place until the host requests overlap resolution', () => {
    const onPositions = vi.fn()
    const view: WorkspaceView = {
      positions: new Map([['a', { x: 231, y: 57 }], ['b', { x: 231, y: 57 }]]),
      nodeStyles: new Map([['a', { template: 'detail' }], ['b', { template: 'compact' }]]),
      lockedIds: ['a'],
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={data} view={view} readOnly={false} onPositions={onPositions} />)
    expect(html.match(/transform="translate\(231 57\)"/g)).toHaveLength(2)
    expect(onPositions).not.toHaveBeenCalled()
  })

  it('marks visible position locks alongside custom cards and badges, unless an explicit empty list overrides the view', () => {
    const view: WorkspaceView = {
      positions: new Map(), nodeStyles: new Map(), lockedIds: ['a', 'hidden', 'a'],
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={data} view={view}
      renderNode={({ name }) => <text>{name}</text>} renderBadge={() => <circle r={5} />} />)
    expect(html).toContain('aria-label="Shop · a · Position locked"')
    expect(html.match(/data-locked="true"/g)).toHaveLength(1)
    expect(html).toContain('class="ec-lock" aria-hidden="true" pointer-events="none"')
    expect(html.match(/class="ec-badge"/g)).toHaveLength(2)
    expect(html.match(/class="ec-content"/g)).toHaveLength(2)
    expect(renderToStaticMarkup(<WorkspaceCanvas data={data} view={view} lockedIds={[]} />))
      .not.toMatch(/data-locked|ec-lock|Position locked/)
  })

  it.each(['68ms', '382ms'])('renders a business status and %s beside named ports without resizing the card', latency => {
    const graph: StrataData = {
      ...data,
      nodes: [{
        ...data.nodes[0], attrs: { state: '正常', latency },
        ports: { inputs: ['request'], outputs: ['ok', 'retry', 'error'] },
      }, data.nodes[1]],
    }
    const view: WorkspaceView = {
      positions: new Map(),
      nodeStyles: new Map([['a', {
        template: 'business', shape: 'pill', icon: 'chart', statusKey: 'state', metricKey: 'latency', metricLabel: '延迟',
      }]]),
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={graph} locale="zh-CN" view={view}
      readOnly={false} onConnect={vi.fn()} />)
    const title = '商城 · a · 正常 · 延迟 ' + latency
    expect(html).toContain('aria-label="' + title + '"')
    expect(html).toContain('<title>' + title + '</title>')
    expect(html).toMatch(/class="ec-card"[^>]*width="146" height="60" rx="30"/)
    expect(html).toContain('class="ec-business" data-tone="success"')
    expect(html).toContain('class="ec-glyph" data-glyph="chart"')
    expect(html).toContain('class="ec-business-dot"')
    expect(html).toMatch(/class="ec-business-title"[^>]*>商城</)
    expect(html).toMatch(/class="ec-business-status"[^>]*>正常</)
    expect(html).toMatch(/class="ec-business-label"[^>]*>延迟</)
    expect(html).toMatch(new RegExp('class="ec-business-value"[^>]*>' + latency + '<'))
    expect(html).toMatch(/data-port-name="retry"[^>]*translate\(73 0\)/)
    expect(html.match(/class="ec-name"/g)).toHaveLength(1)
  })

  it('clips long business text without shortening the accessible name or falling back for zero and false', () => {
    const label = 'International payments and settlement'
    const status = '等待上游系统返回结果'
    const value = '1234567890.95ms'
    const graph = { ...data, nodes: [
      { ...data.nodes[0], label, attrs: { status, metric: value } },
      { ...data.nodes[1], attrs: { status: false, metric: 0 } },
    ] }
    const view: WorkspaceView = {
      positions: new Map(),
      nodeStyles: new Map([['a', { template: 'business', metricLabel: '响应时间分位数' }], ['b', { template: 'business' }]]),
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={graph} view={view} />)
    const title = label + ' · a · ' + status + ' · 响应时间分位数 ' + value
    expect(html).toContain('aria-label="' + title + '"')
    expect(html).toContain('<title>' + title + '</title>')
    for (const part of ['title', 'status', 'label', 'value']) {
      expect(html).toMatch(new RegExp('class="ec-business-' + part + '"[^>]*>[^<]*…</text>'))
    }
    expect(html).toContain('class="ec-business" data-tone="danger"')
    expect(html).toContain('aria-label="Pay · b · false · Metric 0"')
    expect(html).toMatch(/class="ec-business-value"[^>]*>0</)
  })

  it('keeps registered and fallback node renderers ahead of the business template', () => {
    const graph = { ...data, nodes: [
      { ...data.nodes[0], type: 'shop', attrs: { status: 'healthy' } },
      data.nodes[1],
    ] }
    const view: WorkspaceView = {
      positions: new Map(),
      nodeStyles: new Map([['a', { template: 'business' }], ['b', { template: 'business' }]]),
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={graph} view={view}
      nodeRenderers={new Map([['shop', () => <text>Registered</text>]])}
      renderNode={() => <text>Fallback</text>} />)
    expect(html).toContain('Registered')
    expect(html).toContain('Fallback')
    expect(html).not.toMatch(/ec-business|healthy/)
  })

  it('keeps host theme and badge overrides inside one instance and resolves implicit edge ids', () => {
    const graph = { ...data, relations:[{source:'a',target:'b',type:'calls',label:{'zh-CN':'请求'}}] }
    const badge = vi.fn(({ name }) => <text>{'badge-'+name}</text>)
    const edge = vi.fn(({ label }) => <text>{'edge-'+label}</text>)
    const html = renderToStaticMarkup(<WorkspaceCanvas data={graph} locale="zh-CN"
      layout={{mode:'layered'}} selectedIds={['a']}
      tokens={{background:'#fffcef',layerColors:['#aabbcc'],text:'#334455'}}
      renderNode={({name})=><text>{name}</text>} renderBadge={badge} renderEdgeLabel={edge} />)
    expect(badge).toHaveBeenCalledTimes(2)
    expect(edge).toHaveBeenCalledWith(expect.objectContaining({
      id:'a|calls|b', relation:graph.relations[0], label:'请求', selected:false, near:true,
    }))
    for(const token of ['--ec-base:#fffcef','--ec-tone:#aabbcc','badge-商城','edge-请求','translate(73 -30)'])
      expect(html).toContain(token)
    const other = renderToStaticMarkup(<WorkspaceCanvas data={graph}/>)
    expect(other).not.toMatch(/#fffcef|#aabbcc|badge-商城|edge-请求/)
  })
  it('applies manual positions ahead of the supplied layout, and can omit edge labels', () => {
    const html=renderToStaticMarkup(<WorkspaceCanvas data={data} layout={{mode:'grid',gapX:313}}
      view={{positions:new Map([['a',{x:-50,y:-60}]]),nodeStyles:new Map()}}
      renderEdgeLabel={()=>null} />)
    expect(html).toContain('translate(-50 -60)')
    expect(html).toContain('translate(313 0)')
    expect(html).not.toContain('>calls</text>')
    expect(html).toContain('Shop → calls → Pay')
  })
  it('renders isolated read-only SVGs on the server even with edit callbacks', () => {
    const connect = vi.fn()
    const html = renderToStaticMarkup(<StrictMode>
      <WorkspaceCanvas data={data} onConnect={connect} />
      <WorkspaceCanvas data={data} locale="zh-CN" light />
    </StrictMode>)
    expect(html).toContain('data-readonly="true"')
    expect(html).toContain('Shop')
    expect(html).toContain('商城')
    expect(html).toContain('data-light="true"')
    expect(html).toContain('class="ec-fit"')
    expect(html).not.toMatch(/ec-auto|ec-port|<canvas|<animateMotion/)
    expect(connect).not.toHaveBeenCalled()
    const markers = [...html.matchAll(/<marker id="([^"]+)"/g)].map(m => m[1])
    expect(new Set(markers).size).toBe(2)
    for (const id of markers) expect(html).toContain('url(#' + id + ')')
  })

  it('passes localized node details to the SVG slot and preserves card chrome and view settings', () => {
    const view: WorkspaceView = {
      positions: new Map([['a', { x: 210, y: 112 }]]),
      nodeStyles: new Map([['a', { template: 'detail', shape: 'pill' }]]),
      edgeStyles: new Map([['request', { flow: 'fast', pattern: 'dashed' }]]),
      frames: new Map([['apps', { title: 'APIs', color: '#eeaa11', members: ['a', 'other'] }]]),
      theme: 'orchid',
    }
    const before = structuredClone(view)
    const renderNode = vi.fn((p: WorkspaceNodeRenderProps) => <text>{'custom-' + p.node.id}</text>)
    const html = renderToStaticMarkup(<WorkspaceCanvas data={data} locale="zh-CN" view={view}
      readOnly={false} onConnect={vi.fn()} selectedIds={['a']} renderNode={renderNode} />)
    expect(renderNode).toHaveBeenCalledWith(expect.objectContaining({
      node: data.nodes[0], name: '商城', layerName: '服务', selected: true, small: false,
      width: 146, height: 74, style: view.nodeStyles.get('a'),
    }))
    expect(renderNode.mock.calls[1][0].selected).toBe(false)
    expect(html).toContain('custom-a')
    expect(html).toContain('<title>APIs · 1/2</title>')
    expect(html).not.toContain('class="ec-name"')
    for (const text of ['translate(210 112)', 'ec-card', 'ec-port', 'ec-auto', 'data-theme="orchid"',
      'data-count="1/2"', 'data-pattern="dashed"', 'data-flow="fast"']) expect(html).toContain(text)
    expect(view).toEqual(before)
  })

  it('gives the selected edge priority and requires an explicit connection handler', () => {
    const html = renderToStaticMarkup(<WorkspaceCanvas data={data} selectedIds={['a']}
      edgeId="request" readOnly={false} />)
    expect(html).toMatch(/data-edge-id="request"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/data-node-id="a"[^>]*aria-pressed="false"/)
    expect(html).not.toContain('ec-port')
    expect(html).toContain('ec-auto')
  })

  it('checks empty data and both size limits before invoking node renderers', () => {
    const renderNode = vi.fn(() => null)
    for (const [nodes, relations, text] of [
      [0, 0, 'No nodes'], [61, 0, '60 nodes'], [2, 201, '200 relations'],
    ] as const) {
      const graph = { ...data, nodes: Array(nodes).fill(null), relations: Array(relations).fill(null) }
      const html = renderToStaticMarkup(<WorkspaceCanvas data={graph} renderNode={renderNode} />)
      expect(html).toContain('role="status"')
      expect(html).toContain(text)
      expect(html).not.toContain('<svg')
      expect(renderToStaticMarkup(<WorkspaceCanvas data={graph} locale="zh-CN" />))
        .toContain(nodes ? '更小的子图' : '暂无节点')
    }
    expect(renderNode).not.toHaveBeenCalled()
  })

  it('renders the inclusive limits with a finite grid and no browser APIs', () => {
    const graph = {
      ...data,
      nodes: Array.from({ length: 60 }, (_, i) => ({ ...data.nodes[0], id: String(i) })),
      relations: Array.from({ length: 200 }, (_, i) => ({
        id: 'r' + i, source: String(i % 60), target: String((i + 1) % 60),
      })),
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={graph} />)
    expect(html.match(/class="ec-node"/g)).toHaveLength(60)
    expect(html.match(/class="ec-edge"/g)).toHaveLength(200)
    expect(html).not.toMatch(/NaN|Infinity/)
  })
})
