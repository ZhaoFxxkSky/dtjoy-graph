import { useEffect, useRef, useState } from 'react'
import { createImpactReport, readImpactReport, type StrataData } from 'dtjoy-graph'
import { RULE, type Preview } from './payment'
import './impact-files.css'

const MAX_FILE = 512 * 1024
const revision = (graph: StrataData, version: 0 | 1) => 'dependency-v1/' + graph.layers.length + '/' + (version ? 'after' : 'before')

interface Props {
  graphs: readonly [StrataData, StrataData]
  selection: Preview
  zh: boolean
  onChoose: (next: Preview) => void
}

export function ImpactFiles({ graphs, selection: { id, version }, zh, onChoose }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const requests = useRef(0)
  const [notice, setNotice] = useState<{ id: string; version: number; text: string }>()
  const feedback = notice?.id === id && notice.version === version ? notice.text : ''
  const setFeedback = (text: string) => setNotice({ id, version, text })
  useEffect(() => {
    setNotice(previous => previous?.id === id && previous.version === version ? previous : undefined)
    return () => { requests.current++ }
  }, [id, version])

  function save() {
    requests.current++
    const data = graphs[version]
    const report = createImpactReport(data, RULE, revision(data, version), id)
    const file = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'payments-' + (version ? 'after' : 'before') + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setFeedback(zh ? '已生成 JSON，包含节点和关系 ID。' : 'JSON prepared with node and relation IDs.')
  }

  async function load(file: File) {
    const token = ++requests.current
    if (file.size > MAX_FILE) {
      setFeedback(zh ? '文件过大，请选择 512 KiB 以内的报告。' : 'Choose a report up to 512 KiB.')
      return
    }
    try {
      const raw: unknown = JSON.parse(await file.text())
      if (token !== requests.current) return
      // 只接受这个演示可以重放的规则和两个已知版本，不能让导入值替换当前图。
      const target = typeof raw === 'object' && raw && 'revision' in raw && raw.revision === revision(graphs[1], 1) ? 1 : 0
      const report = readImpactReport(raw, graphs[target], revision(graphs[target], target))
      const { query, selected } = report
      if (query.root !== RULE.root || query.direction !== RULE.direction || query.maxHops !== undefined ||
          query.maxResults !== undefined || query.types.length !== RULE.types.length || !RULE.types.every(t => query.types.includes(t))) {
        throw new Error('Different traversal rules')
      }
      const restored = selected ?? report.result.hits[0]?.id
      if (!restored) throw new Error('No path to replay')
      onChoose({ version: target, id: restored })
      setNotice({ id: restored, version: target, text: zh ? '已核对数据并恢复路径。' : 'Report verified and path restored.' })
    } catch {
      if (token === requests.current) setFeedback(zh ? '无法恢复，请检查报告格式、数据版本、层数和查询规则。' : 'Check the report format, revision, layer count and query rules.')
    }
  }

  return (
    <div className="impact-files">
      <div>
        <button type="button" onClick={save}>
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8m-3-3 3 3 3-3M2 10v4h12v-4" /></svg>
          {zh ? '导出报告' : 'Export JSON'}
        </button>
        <button type="button" onClick={() => input.current?.click()}>
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 10V2M5 5l3-3 3 3M2 10v4h12v-4" /></svg>
          {zh ? '导入报告' : 'Import JSON'}
        </button>
        <input hidden ref={input} type="file" accept=".json,application/json" onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void load(file)
        }} />
      </div>
      <p role="status">{feedback || (zh ? 'JSON 仅在本机处理，导入后可重放所选路径。' : 'Local JSON only. Import to replay the selected path.')}</p>
    </div>
  )
}
