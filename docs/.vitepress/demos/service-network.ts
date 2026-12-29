import type { StrataData, WorkspacePosition } from 'dtjoy-graph/headless'

// 每个业务域包含一个中心和四圈子节点，无需网络或随机数。
export function serviceNetwork(narrow: boolean) {
  const data: StrataData = { version: 2, layers: [], nodes: [], relations: [] }
  const positions = new Map<string, WorkspacePosition>()
  const domains = ['订单', '支付', '账户', '库存', '配送', '售后']
  // 窄屏只交换行列，保留业务域之间的调用关系。
  const columns = 3
  for (const [i, name] of domains.entries()) {
    const layer = 'd' + i
    const column = i % columns
    const row = Math.floor(i / columns)
    const cx = (narrow ? row : column) * 2420
    const cy = (narrow ? column : row) * 2160
    data.layers.push({ id: layer, name })
    let previous: string[] = []
    let number = 0
    for (let ring = 0; ring <= 4; ring++) {
      const count = ring * 7 || 1
      const current: string[] = []
      for (let j = 0; j < count; j++) {
        const id = layer + '-' + number
        const label = ring ? name + '服务 ' + number : name + '中心'
        const angle = j / count * 2 * Math.PI + i * 0.63
        const radius = 212 * ring * (1 + 0.09 * Math.sin(angle * 3 + i))
        positions.set(id, { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius })
        data.nodes.push({ id, label, layer })
        current.push(id)
        if (ring) {
          const parent = previous[Math.round(j * previous.length / count) % previous.length]
          data.relations.push({ source: parent, target: id, type: '调用' })
        }
        number++
      }
      if (ring) current.forEach((source, k) => {
        data.relations.push({ source, target: current[(k + 1) % count], type: '同步' })
      })
      previous = current
    }
    if (i % columns) data.relations.push({ source: 'd' + (i - 1) + '-0', target: layer + '-0' })
    if (i >= columns) data.relations.push({ source: 'd' + (i - columns) + '-0', target: layer + '-0' })
  }
  return { data, positions }
}
