import type { StrataData } from '@dtjoy-graph/core/headless'

export const orders: StrataData = {
  version: 2,
  layers: [
    { id: 'service', name: 'Services' },
    { id: 'table', name: 'Tables' },
  ],
  nodes: [
    { id: 'checkout', layer: 'service', label: 'Checkout' },
    { id: 'billing', layer: 'service', label: 'Billing' },
    { id: 'delivery', layer: 'service', label: 'Delivery' },
    { id: 'orders', layer: 'table', label: 'orders' },
    { id: 'invoices', layer: 'table', label: 'invoices' },
    { id: 'shipments', layer: 'table', label: 'shipments' },
  ],
  relations: [
    { source: 'checkout', target: 'billing', type: 'calls' },
    { source: 'billing', target: 'delivery', type: 'calls' },
    { source: 'checkout', target: 'orders', type: 'writes' },
    { source: 'billing', target: 'invoices', type: 'writes' },
    { source: 'delivery', target: 'shipments', type: 'writes' },
    { source: 'invoices', target: 'orders', type: 'fk' },
    { source: 'shipments', target: 'orders', type: 'fk' },
  ],
}

export const withRefunds: StrataData = {
  ...orders,
  nodes: [...orders.nodes, { id: 'refunds', layer: 'table', label: 'refunds' }],
  relations: [
    ...orders.relations,
    { source: 'billing', target: 'refunds', type: 'writes' },
    { source: 'refunds', target: 'invoices', type: 'fk' },
  ],
}
