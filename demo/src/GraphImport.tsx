import { useEffect, useRef, useState } from 'react'
import { checkImport, DEFAULT_FIELDS, MAX_GRAPH_BYTES, type GraphMapping, type graphFields, type ImportJob, type ImportResult, type parseGraph } from './import-graph'
import { downloadJSON, exampleJSON } from './explorer-data'
import ImportWorker from './import-worker.ts?worker&inline'
import './import-mapping.css'

export type GraphSource = ReturnType<typeof parseGraph>

export function GraphWarnings({ warnings, zh }: { warnings: string[]; zh: boolean }) {
  const [shown, setShown] = useState(4)
  return <div className="ex-warnings">
    <ul>{warnings.slice(0, shown).map((s, i) => <li key={i}>{s}</li>)}</ul>
    {warnings.length > shown && <button className="ex-link" onClick={() => setShown(shown + 40)}>
      {zh ? '显示更多提示' : 'More warnings'} ({shown}/{warnings.length})
    </button>}
  </div>
}

interface Props {
  zh: boolean
  onApply: (parsed: GraphSource | null) => void
}

const WORKER_BYTES = 128 * 1024
type Fields = ReturnType<typeof graphFields>
const columns = [
  ['nodeId', '节点 ID', 'Node ID'], ['nodeName', '节点名称', 'Node name'],
  ['nodeLayer', '节点图层', 'Node layer'], ['nodeType', '节点类型', 'Node type'],
  ['edgeFrom', '关系起点', 'Edge source'], ['edgeTo', '关系终点', 'Edge target'],
  ['edgeId', '关系 ID', 'Edge ID'], ['edgeType', '关系类型', 'Edge type'],
] as const

function defaults(fields: Fields): GraphMapping {
  const mapping: GraphMapping = {}
  for (const [key] of columns) {
    const options = key.startsWith('node') ? fields.nodes : fields.edges
    mapping[key] = options.includes(DEFAULT_FIELDS[key]) ? DEFAULT_FIELDS[key] : ''
  }
  return mapping
}

function Preview({ graph, zh }: { graph: GraphSource; zh: boolean }) {
  const { nodes, relations } = graph.data
  return <section className="im-preview" aria-live="polite">
    <strong>{zh ? '映射预览' : 'Mapping preview'}</strong>
    <small>{zh ? '各显示前 3 条，未映射的字段不会导入。' : 'First 3 of each. Unmapped fields are omitted.'}</small>
    <b>{zh ? '节点' : 'Nodes'} ({nodes.length})</b>
    {nodes.slice(0, 3).map(node => <div key={node.id}>
      <code>{node.id}</code> {String(node.label)} · {[node.layer, node.type].filter(Boolean).join(' · ')}
    </div>)}
    <b>{zh ? '关系' : 'Edges'} ({relations.length})</b>
    {relations.slice(0, 3).map((edge, i) => <div key={i}>
      <code>{edge.source} → {edge.target}</code> {[edge.type, edge.id].filter(Boolean).join(' · ')}
    </div>)}
  </section>
}

export function GraphImport({ zh, onApply }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [file, setFile] = useState<File>()
  const [fields, setFields] = useState<Fields>()
  const [mapping, setMapping] = useState<GraphMapping>({})
  const [busy, setBusy] = useState(false)
  const [cancelled, setCancelled] = useState(false)
  const [error, setError] = useState('')
  const [checked, setChecked] = useState<GraphSource>()
  const request = useRef(0)
  const worker = useRef<Worker | null>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const ready = !!file || !!text.trim()

  function stop() {
    request.current++
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => stop, [])
  useEffect(() => {
    if (error || checked || cancelled) feedback.current?.scrollIntoView({ block: 'nearest' })
  }, [error, checked, cancelled])

  function resetCheck() {
    stop()
    setBusy(false)
    setChecked(undefined)
    setCancelled(false)
    setError('')
  }

  function update(next: string) {
    resetCheck()
    setFields(undefined)
    setFile(undefined)
    setText(next)
  }

  async function readFile(file: File) {
    update('')
    if (file.size > MAX_GRAPH_BYTES) {
      setError(zh ? '文件不能超过 2 MiB。' : 'File exceeds 2 MiB.')
      return
    }
    // 大文件交给 Worker 直接读取，不把几万行原始文本渲染到输入框。
    if (file.size >= WORKER_BYTES) return setFile(file)
    const token = request.current
    setBusy(true)
    try {
      const bytes = await file.arrayBuffer()
      if (token === request.current) update(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } catch {
      if (token !== request.current) return
      setBusy(false)
      setError(zh ? '读取失败，请使用 UTF-8 文件。' : 'Cannot read file. Please use UTF-8.')
    }
  }

  function run(inspect: boolean) {
    resetCheck()
    const token = request.current
    const fallback = zh ? '解析失败，请重新选择文件或粘贴 JSON。' : 'Could not parse the graph. Reopen the file or paste JSON.'
    const job: ImportJob = { source: file ?? text, locale: zh ? 'zh-CN' : 'en', fields: inspect, mapping: fields ? mapping : undefined }
    function finish(result: ImportResult) {
      if (token !== request.current) return
      stop()
      setBusy(false)
      const dialog = input.current?.closest('dialog')
      if (dialog && !dialog.open) return
      if ('error' in result) return setError(result.error)
      if ('fields' in result) {
        setMapping(defaults(result.fields))
        setFields(result.fields)
      } else if (fields || result.graph.warnings.length) setChecked(result.graph)
      else onApply(result.graph)
    }
    try {
      if (!file && text.length < WORKER_BYTES && new TextEncoder().encode(text).length < WORKER_BYTES) {
        finish(checkImport(text, job))
        return
      }
      if (!file && text.length > MAX_GRAPH_BYTES) return setError(zh ? '文件不能超过 2 MiB。' : 'File exceeds 2 MiB.')
      setBusy(true)
      const task = new ImportWorker({ name: 'graph-import' })
      worker.current = task
      task.onmessage = (event: MessageEvent<ImportResult>) => finish(event.data)
      task.onerror = event => {
        event.preventDefault()
        finish({ error: fallback })
      }
      task.onmessageerror = () => finish({ error: fallback })
      task.postMessage(job)
    } catch (e) {
      finish({ error: e instanceof Error ? e.message : fallback })
    }
  }

  return (
    <div className="ex-import" data-mapping={!!fields}>
      <p>{zh ? '选择本地文件或粘贴 JSON。数据只在此页面处理，刷新后清除。' : 'Open a local file or paste JSON. Data stays in this tab until reload.'}</p>
      <div className="ex-actions">
        <input type="file" ref={input} hidden accept=".json,application/json" onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void readFile(file)
        }} />
        <button className="ex-btn" onClick={() => input.current?.click()}>{zh ? '选择文件' : 'Choose file'}</button>
        <button className="ex-link" onClick={() => downloadJSON(exampleJSON(zh), 'dtjoy-example.json')}>{zh ? '下载示例 JSON' : 'Download sample'}</button>
      </div>
      {file ? <div className="im-file">
        <strong>{file.name}</strong><span>{Math.ceil(file.size / 1024)} KiB</span>
        <button className="ex-link" onClick={() => update('')}>{zh ? '改用粘贴' : 'Paste instead'}</button>
      </div> : <textarea value={text} spellCheck={false} autoComplete="off" onChange={e => update(e.target.value)}
        aria-label={zh ? '粘贴 JSON' : 'Paste JSON'}
        placeholder={'{\n  "nodes": [{"id": 1, "name": "Shop"}, {"id": 2, "name": "API"}],\n  "edges": [{"from": 1, "to": 2, "type": "calls"}]\n}'} />
      }
      <small>{zh ? '支持 StrataData v2 或 nodes + edges。上限为 2 MiB、10,000 个节点、30,000 条关系。' : 'StrataData v2 or nodes + edges. Up to 2 MiB, 10,000 nodes and 30,000 edges.'}</small>
      <button className="im-toggle" disabled={!ready || busy} aria-label={zh ? '字段映射' : 'Map fields'} aria-expanded={!!fields} onClick={() => {
        if (!fields) return run(true)
        resetCheck()
        setFields(undefined)
      }}>
        <span>{zh ? '字段映射' : 'Map fields'}</span>
        <span>{zh ? '自定义 nodes 和 edges 的列名' : 'Custom keys in nodes and edges'}</span>
        <span aria-hidden="true">{fields ? '−' : '+'}</span>
      </button>
      {fields && <div className="im-mapping">
        {(['nodes', 'edges'] as const).map(kind => {
          const list = fields[kind]
          const isNode = kind === 'nodes'
          if (!isNode && !fields.edgeCount) return null
          return <fieldset key={kind} disabled={busy}>
            <legend>{kind} · {isNode ? fields.nodeCount : fields.edgeCount}</legend>
            {columns.filter(([key]) => key.startsWith(isNode ? 'node' : 'edge')).map(([key, chinese, english]) => {
              const name = zh ? chinese : english
              const required = key === 'nodeId' || key === 'edgeFrom' || key === 'edgeTo'
              const empty = required ? (zh ? '请选择' : 'Choose field') : (zh ? '不映射' : 'Omit')
              const change = (value: string) => {
                resetCheck()
                setMapping(old => ({ ...old, [key]: value }))
              }
              return <label key={key}>
                <span>{name}{required && <i aria-hidden="true"> *</i>}</span>
                {list.length > 100 ? <input aria-label={name} value={mapping[key]} required={required} placeholder={zh ? '输入字段名' : 'Enter key'}
                  onChange={e => change(e.target.value)} /> :
                  <select aria-label={name} value={mapping[key]} required={required} onChange={e => change(e.target.value)}>
                    <option value="">{empty}</option>
                    {list.map(field => <option key={field} value={field}>{field}</option>)}
                  </select>}
              </label>
            })}
          </fieldset>
        })}
        <small>{zh ? '* 为必填项。未映射的名称和图层分别使用节点 ID 和 default。' : '* Required. Missing names use the node ID. Missing layers use “default”.'}</small>
      </div>}
      <div className="im-feedback" ref={feedback}>
        {error && <p role="alert">{error}</p>}
        {fields && checked && <Preview graph={checked} zh={zh} />}
        {!!checked?.warnings.length && <div role="status">
          <p>{zh ? '发现以下提示，请确认后继续。' : 'Review the warnings before proceeding.'}</p>
          <GraphWarnings warnings={checked.warnings} zh={zh} />
        </div>}
        {cancelled && <p role="status">{zh ? '已取消，当前图未更改。' : 'Cancelled. The current graph is unchanged.'}</p>}
      </div>
      <div className="ex-actions ex-foot">
        {busy ? <>
          <span role="status">{zh ? '正在读取和校验…' : 'Reading and validating…'}</span>
          <button className="ex-btn" onClick={() => { resetCheck(); setCancelled(true) }}>{zh ? '取消解析' : 'Cancel parsing'}</button>
        </> : <>
          <button className="ex-link" onClick={() => onApply(null)}>{zh ? '恢复示例' : 'Restore sample'}</button>
          <button className="ex-btn ex-primary" disabled={!ready} onClick={() => checked ? onApply(checked) : run(false)}>
            {checked ? (zh ? '确认导入' : 'Confirm import') : fields ? (zh ? '预览映射' : 'Preview mapping') : (zh ? '导入并查看' : 'Import and view')}
          </button>
        </>}
      </div>
    </div>
  )
}
