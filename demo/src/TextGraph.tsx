import { useMemo, useRef, useState } from 'react'
import { pickText, type StrataData } from 'dtjoy-graph'
import { NodeSearch } from 'dtjoy-graph/react'
import { PaymentImpact } from './PaymentImpact'
import { analyzePayments, type Preview } from './payment'
import './text-graph.css'

interface Props {
  data: StrataData
  graphs: readonly [StrataData, StrataData] | null
  zh: boolean
}

/** The same data and report controls remain usable without a canvas or engine. */
export function TextGraph({ data, graphs, zh }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [current, setCurrent] = useState(graphs ? 'payments' : data.nodes[0]?.id ?? '')
  const heading = useRef<HTMLHeadingElement>(null)
  const locale = zh ? 'zh-CN' : 'en'
  const graph = graphs && preview ? graphs[preview.version] : data
  const impact = useMemo(() => graphs ? analyzePayments(graphs) : null, [graphs])
  const nodes = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph])
  const layers = new Map(graph.layers.map(l => [l.id, pickText(l.name, locale) ?? l.id]))
  const selected = nodes.get(current)
  const name = (id: string) => pickText(nodes.get(id)?.label, locale) ?? id
  const links: { other: string; incoming: boolean; label: string }[] = []
  for (const edge of graph.relations) {
    if (edge.source !== current && edge.target !== current) continue
    const incoming = edge.target === current
    links.push({
      other: incoming ? edge.source : edge.target, incoming,
      label: pickText(edge.label, locale) ?? edge.type ?? (zh ? '关联' : 'Related'),
    })
  }
  // 包含关系单独存在于 parent 字段中，也允许从表走到字段再返回。
  const contains = zh ? '包含' : 'Contains'
  if (selected?.parent) links.push({ other: selected.parent, incoming: true, label: contains })
  for (const node of graph.nodes) if (node.parent === current) links.push({ other: node.id, incoming: false, label: contains })

  const follow = (id: string) => {
    setCurrent(id)
    requestAnimationFrame(() => heading.current?.focus())
  }
  const choose = (next: Preview | null) => {
    setPreview(next)
    setCurrent(next?.id ?? 'payments')
  }
  return (
    <main className="text-graph">
      <header>
        <strong>dtjoy-graph</strong>
        <h1>{graph.title ?? (zh ? '图谱文本视图' : 'Graph reader')}</h1>
        <p>{zh ? 'WebGL 不可用，已切换为文本视图。搜索节点或沿关系浏览图谱。' : 'WebGL is unavailable. Use this text view to find nodes and follow their connections.'}</p>
        <a style={{ color: 'var(--accent)' }} href={'?view=explore&lang=' + (zh ? 'zh' : 'en')}>
          {zh ? '导入数据与局部探索' : 'Import data and explore'}
        </a>
      </header>
      <div className="text-graph-body">
        <aside>
          {graphs && impact && (preview ? (
            <PaymentImpact graphs={graphs} analysis={impact} selection={preview} zh={zh} onChoose={choose} />
          ) : (
            <button type="button" className="impact-open" onClick={() => choose({ version: 1, id: 'invoice' })}>
              {zh ? '查看支付表影响' : 'Explore payments table impact'}<span aria-hidden="true">→</span>
            </button>
          ))}
          <NodeSearch strata={null} data={graph} locale={locale} onPick={hit => follow(hit.id)} />
        </aside>
        <section className="text-node" aria-label={zh ? '节点关系' : 'Node connections'}>
          <p>{[graphs && (preview?.version ? (zh ? '变更后' : 'After') : (zh ? '变更前' : 'Before')),
            selected && layers.get(selected.layer), selected?.type].filter(Boolean).join(' · ')}</p>
          <h2 tabIndex={-1} ref={heading}>{selected ? name(current) : zh ? '请选择节点' : 'Choose a node'}</h2>
          <code>{current}</code>
          {selected && !links.length && <p>{zh ? '该节点暂无关系。' : 'This node has no connections.'}</p>}
          <ul key={current}>
            {links.map(({ other, incoming, label }, index) => (
              <li key={index}>
                <button type="button" onClick={() => follow(other)}>
                  <span>{incoming ? '←' : '→'} {label}</span>
                  <b>{name(other)}</b>
                  <small>{layers.get(nodes.get(other)?.layer ?? '')} · {other}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}
