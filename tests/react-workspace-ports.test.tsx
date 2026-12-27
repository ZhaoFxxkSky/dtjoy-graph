import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  WorkspaceCanvas, type WorkspaceCanvasProps, type WorkspaceConnectionIssue, type WorkspaceConnectionRules,
  type WorkspaceNodeRenderer, type WorkspaceNodePorts, type WorkspacePortSelection,
} from '@dtjoy-graph/react/workspace'
import { workspacePortRoute } from '@dtjoy-graph/core/workspace'

const data: WorkspaceCanvasProps['data'] = {
  version: 2, layers: [{ id: 'layer', name: 'Services' }],
  nodes: [{ id: 'a', layer: 'layer', label: 'Billing' }, { id: 'b', layer: 'layer', label: 'Payments' }],
  relations: [{ source: 'a', target: 'b' }],
}
const outputs: WorkspaceNodePorts = { outputs: ['ok', 'retry', 'fail'] }
const selection: WorkspacePortSelection = { sourcePort: 'fail', targetPort: 'cancel' }
const named: WorkspaceCanvasProps['data'] = {
  ...data,
  nodes: [
    { ...data.nodes[0], type: 'decision', ports: outputs },
    { ...data.nodes[1], type: 'service', ports: { inputs: ['accept', 'cancel'] } },
  ],
  relations: [{ source: 'a', target: 'b', ...selection }],
}

describe('React workspace connection ports', () => {
  it('does not enable ports with rejection handling alone or while read-only', () => {
    const onConnect = vi.fn()
    const onConnectRejected = vi.fn<(issue: WorkspaceConnectionIssue) => void>()
    for (const options of [{ readOnly: false }, { onConnect }, { onConnect, readOnly: true }]) {
      const html = renderToStaticMarkup(<WorkspaceCanvas {...options} data={data}
        connectionRules={{ allowSelf: false }} onConnectRejected={onConnectRejected} />)
      expect(html).not.toMatch(/ec-port|ec-connection-issue|ec-preview/)
    }
    expect(onConnect).not.toHaveBeenCalled()
    expect(onConnectRejected).not.toHaveBeenCalled()
  })

  it('renders keyboard-accessible ports without evaluating custom checks or rejecting existing edges', () => {
    const check = vi.fn(() => 'Blocked by host')
    const rules: WorkspaceConnectionRules = { allowParallel: false, checks: [check] }
    const html = renderToStaticMarkup(<WorkspaceCanvas data={data} locale="zh-CN" readOnly={false}
      connectionRules={rules} onConnect={vi.fn()} />)
    expect(html.match(/class="ec-port"/g)).toHaveLength(2)
    expect(html).toMatch(/data-port-id="a" role="button" tabindex="0" aria-label="从此节点连线 Billing"/i)
    expect(html).not.toMatch(/ec-connection-issue|data-invalid="true"/)
    expect(check).not.toHaveBeenCalled()
  })

  it('uses the renderer registered for the node type, then a global renderer or the built-in card', () => {
    const decision: WorkspaceNodeRenderer = ({ name, selected, height }) =>
      <text data-active={selected} data-height={height}>{'Check ' + name}</text>
    const nodeRenderers = new Map([['decision', decision]])
    const renderNode = vi.fn<WorkspaceNodeRenderer>(({ name }) => <text>{'Fallback ' + name}</text>)
    const html = renderToStaticMarkup(<WorkspaceCanvas data={named} selectedIds={['a']}
      nodeRenderers={nodeRenderers} renderNode={renderNode} />)
    expect(html).toContain('data-active="true" data-height="60">Check Billing')
    expect(html).toContain('Fallback Payments')
    expect(renderNode).toHaveBeenCalledTimes(1)
    const standard = renderToStaticMarkup(<WorkspaceCanvas data={named} nodeRenderers={nodeRenderers} />)
    expect(standard).toContain('Check Billing')
    expect(standard.match(/class="ec-name"/g)).toHaveLength(1)
    expect(standard).not.toContain('ec-port')
  })

  it.each(['curve', 'orthogonal'] as const)('routes saved %s connections to the chosen card sockets in read-only and edit modes', routing => {
    const boxes = new Map([['a', { x: 0, y: 0, w: 146, h: 74 }], ['b', { x: 300, y: 0, w: 146, h: 40 }]])
    const path = workspacePortRoute(named, named.relations[0], boxes, 0, routing === 'orthogonal')!
    const props: WorkspaceCanvasProps = {
      data: named, routing, onConnect: vi.fn(),
      view: { positions: boxes, nodeStyles: new Map([['a', {template:'detail'}], ['b', {template:'compact'}]]) },
    }
    const html = renderToStaticMarkup(<WorkspaceCanvas {...props} readOnly={false} />)
    expect(html).toContain('class="ec-link" d="' + path.d + '"')
    expect(html.match(/data-port-id="a"/g)).toHaveLength(3)
    expect(html.match(/data-input-id="b"/g)).toHaveLength(2)
    expect(html).toMatch(/data-port-name="fail"[^>]*aria-label="Connect from Billing · fail"[^>]*translate\(73 22\)/)
    expect(html).toMatch(/data-port-name="cancel"[^>]*aria-label="Connect to Payments · cancel"[^>]*translate\(-73 10\)/)
    const readOnly = renderToStaticMarkup(<WorkspaceCanvas {...props} />)
    expect(readOnly).toContain('class="ec-link" d="' + path.d + '"')
    expect(readOnly).not.toMatch(/data-port-name|data-input-id/)
  })
})
