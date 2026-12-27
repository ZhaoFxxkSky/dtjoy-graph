import { useState } from 'react'
import { pickText, relationId, type StrataData } from 'dtjoy-graph/headless'

export function RelationList({ graph, zh, name, pick }: {
  graph: StrataData; zh: boolean; name: (id: string) => string; pick: (id: string) => void
}) {
  const [limit, setLimit] = useState(80)
  const endpoint = (id: string) => <button onClick={() => pick(id)}>{name(id)}<code>{id}</code></button>
  return <div className="ex-edges">
    <table>
      <thead><tr>
        <th>{zh ? '起点' : 'Source'}</th><th>{zh ? '关系 →' : 'Relation →'}</th><th>{zh ? '终点' : 'Target'}</th>
      </tr></thead>
      <tbody>{graph.relations.slice(0, limit).map(r => (
        <tr key={relationId(r)}>
          <td>{endpoint(r.source)}</td>
          <td>{pickText(r.label, zh ? 'zh-CN' : 'en') || r.type || '→'}
            {r.label && r.type && pickText(r.label, zh ? 'zh-CN' : 'en') !== r.type && <code>{r.type}</code>}
            <code>{relationId(r)}</code>
          </td>
          <td>{endpoint(r.target)}</td>
        </tr>
      ))}</tbody>
    </table>
    {!graph.relations.length && <p>{zh ? '当前范围没有关系。' : 'No edges in this neighborhood.'}</p>}
    {graph.relations.length > limit && <button className="ex-link" onClick={() => setLimit(limit + 80)}>{zh ? '显示更多' : 'Show more'}</button>}
  </div>
}
