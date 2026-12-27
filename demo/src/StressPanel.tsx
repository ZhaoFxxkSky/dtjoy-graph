import { useEffect, useMemo, useRef, useState } from 'react'
import { createNeighborhoodIndex, type LayoutInfo, type Strata, type StrataData } from 'dtjoy-graph'
import { useStrataState } from 'dtjoy-graph/react'
import './stress-panel.css'

interface Props {
  strata: Strata
  base: StrataData
  zh: boolean
  light: boolean
  hidden: boolean
}

type Measurement = Pick<LayoutInfo, 'ms' | 'strategy' | 'timings' | 'cooperative'> & { changed?: number; hits?: number }
const FRAMES = 12
const BATCH = 16
const QUERIES = 100
const stream = new URLSearchParams(location.search).get('bench') === 'stream'

function modeUrl(next: boolean, base: StrataData, light: boolean) {
  const query = new URLSearchParams(location.search)
  // Both modes restart on the same sample, including when opened with just ?bench=stream.
  if (!query.has('stress')) query.set('stress', String(base.nodes.filter(node => node.layer === 'graph').length))
  if (next) query.set('bench', 'stream')
  else query.delete('bench')
  query.set('theme', light ? 'light' : 'dark')
  return '?' + query
}

function appendChain(data: StrataData): StrataData {
  const table = data.nodes.find(node => node.id === 't0')!
  const batch = Array.from({ length: BATCH }, (_, i) => ({ ...table, id: 'batch' + i, label: 'batch' + i }))
  const edges = batch.map(({ id }, i) => ({ source: id, target: i ? batch[i - 1].id : 't0', type: 'fk' }))
  return { ...data, nodes: [...data.nodes, ...batch], relations: [...data.relations, ...edges] }
}

function measureQueries(data: StrataData): Measurement[] {
  // Sample across the graph. On tiny samples, cycle through every node before repeating.
  const roots = Array.from({ length: QUERIES }, (_, i) => {
    const index = data.nodes.length < QUERIES ? i % data.nodes.length : Math.floor(i * data.nodes.length / QUERIES)
    return data.nodes[index].id
  })
  const start = performance.now()
  const index = createNeighborhoodIndex(data)
  const built = performance.now()
  let hits = 0
  for (const root of roots) {
    hits += index.query({ root, direction: 'both', maxHops: 2, maxNodes: 60 }).nodes.length
  }
  return [{ ms: built - start }, { ms: performance.now() - built, hits }]
}

// Keep the base intact so the user can always restart with the original graph.
function update(data: StrataData, step: number): StrataData {
  if (step === 1) {
    const nodes = data.nodes.map(node => node.id === 't0' ? { ...node, label: 'renamed' } : node)
    return { ...data, nodes }
  }
  if (step === 2) {
    const table = data.nodes.find(node => node.id === 't0')!
    const nodes = [...data.nodes, { ...table, id: 'extra', label: 'New table' }]
    return { ...data, nodes, relations: [...data.relations, { source: 'extra', target: 't0', type: 'fk' }] }
  }
  return { ...data, relations: [...data.relations, { source: 'n0', target: 'extra', type: 'maps-to' }] }
}

export function StressPanel({ strata, base, zh, light, hidden }: Props) {
  const info = useStrataState(strata, 'layout')
  const links = useMemo(() => [modeUrl(false, base, light), modeUrl(true, base, light)], [base, light])
  const [cooperative, setCooperative] = useState(true)
  const [runs, setRuns] = useState<Measurement[]>([])
  const [pending, setPending] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [stopped, setStopped] = useState(false)
  const token = useRef(0)
  const version = useRef(base)
  useEffect(() => {
    version.current = base
    setPending(null)
    setStopped(false)
    setRuns([])
    return () => { token.current++ }
  }, [strata, base])
  useEffect(() => {
    if (pending !== null || !info || info.pending) return
    if (info.error === 'cancelled' && strata.data === version.current) return
    if (info.error || strata.data !== version.current) setStopped(true)
    else if (strata.data === base) setRuns([info])
  }, [base, strata, info, pending])

  const names = stream ? (zh
    ? ['首次布局', '逐帧改名', '追加 16 张表', '建立索引', '查询 100 次']
    : ['Initial layout', 'Live labels', 'Add 16 tables', 'Build index', '100 queries'])
    : zh
    ? ['首次布局', '修改表名', '新增相邻表', '添加跨层映射']
    : ['Initial layout', 'Rename a table', 'Add a linked table', 'Add a mapping']
  const strategies = zh
    ? { reuse: '复用', insert: '局部插入', full: '完整布局', injected: '注入' }
    : { reuse: 'Reuse', insert: 'Local insert', full: 'Full layout', injected: 'Injected' }
  const busy = pending !== null || !!info?.pending
  const interruptible = stream && pending === 1 && !info?.pending
  const cancellable = stream && (pending === 2 || pending === 0) && !!info?.pending
  const current = strata.data ?? base
  const number = (n: number) => n.toLocaleString(zh ? 'zh-CN' : 'en-US')
  const elapsed = (ms: number) => stream ? ms.toFixed(ms < 10 ? 2 : 1) : number(Math.round(ms))
  const run = async (step: number) => {
    if ((busy && !(interruptible && step === 0)) || (step && step !== runs.length)) return
    const task = ++token.current
    const ready = () => !strata.mode && !strata.layoutInfo?.pending && strata.data === version.current
    setPending(step)
    setStopped(false)
    try {
      if (step && !ready()) return setStopped(true)
      if (stream && step === 1) {
        let ms = 0
        let changed = 0
        setProgress(0)
        for (let i = 1; i <= FRAMES; i++) {
          await new Promise<number>(resolve => requestAnimationFrame(resolve))
          if (task !== token.current) return
          if (!ready()) return setStopped(true)
          const start = performance.now()
          changed += strata.updateNodeLabels({ t0: 'live_' + i })
          ms += performance.now() - start
          const next = strata.data
          if (!next || next.relations !== current.relations || strata.layoutInfo?.pending || strata.mode) return setStopped(true)
          version.current = next
          setProgress(i)
        }
        setRuns(steps => [...steps, { ms, changed }])
        return
      }
      if (stream && step === 3) {
        const results = measureQueries(current)
        setRuns(steps => [...steps, ...results])
        return
      }
      const data = step === 0 ? base : stream ? appendChain(current) : update(current, step)
      strata.setData(data, { cooperative: stream && cooperative, view: {} })
      await strata.ready()
      const result = strata.layoutInfo
      if (task !== token.current) return
      if (!result || result.error || result.pending || strata.data !== data) return setStopped(true)
      version.current = data
      setRuns(steps => step ? [...steps, result] : [result])
    } catch (error) {
      if (task === token.current) {
        setStopped(true)
        console.error(error)
      }
    } finally {
      if (task === token.current) setPending(null)
    }
  }
  const cancel = () => {
    if (!strata.cancelLayout()) return
    token.current++
    setPending(null)
  }
  const step = runs.length
  const batch = stream ? runs[2] : undefined
  const phases = batch?.timings
  const phaseNames = zh ? ['校验整理', '数据投影', '布局', '模型', '渲染提交'] : ['Normalize', 'Project', 'Layout', 'Model', 'Render']
  const next = stream && step === 1 ? (zh ? '连续改名 12 帧' : 'Rename over 12 frames')
    : stream && step === 3 ? (zh ? '建索引并查询 100 次' : 'Build index and run 100 queries')
    : names[step]
  return (
    <section className="stress-panel" hidden={hidden} aria-label={zh ? '布局实测' : 'Layout measurements'}>
      <div className="stress-head">
        <strong>{zh ? '布局实测' : 'Layout measurements'}</strong>
        <button type="button" disabled={!cancellable && !interruptible && (busy || (step < 2 && !stopped))} onClick={() => cancellable ? cancel() : void run(0)}>
          {cancellable ? (zh ? '取消更新' : 'Cancel update') : (zh ? '重置数据' : 'Reset data')}
        </button>
      </div>
      <nav className="stress-modes" aria-label={zh ? '实测模式' : 'Measurement mode'}>
        <a href={links[0]} aria-current={!stream ? 'page' : undefined}>{zh ? '单次更新' : 'Single update'}</a>
        <a href={links[1]} aria-current={stream ? 'page' : undefined}>{zh ? '连续更新' : 'Live updates'}</a>
      </nav>
      {stream && <label className="stress-schedule">
        <input type="checkbox" checked={cooperative} disabled={busy || step > 2} onChange={e => setCooperative(e.target.checked)} />
        {zh ? '分阶段提交' : 'Yield between stages'}
        <small>{zh ? '追加时允许浏览器处理交互' : 'Keep input responsive on insert'}</small>
      </label>}
      <div className="stress-counts">
        <span><b>{number(current.nodes.length)}</b>{zh ? '节点' : 'nodes'}</span>
        <span><b>{number(current.relations.length)}</b>{zh ? '关系' : 'relations'}</span>
      </div>
      <ol aria-live="polite" aria-busy={busy}>
        {names.map((name, index) => {
          if (stream && index === 0) return null
          const done = runs[index]
          const detail = done?.strategy ? strategies[done.strategy]
            : done?.changed !== undefined ? (zh ? '更新 ' : 'Updated ') + done.changed
            : done?.hits !== undefined ? number(done.hits) + (zh ? ' 点' : ' nodes') : ''
          return (
            <li key={name} data-current={!done && index === step}>
              <span>{name}</span>
              <small>{detail}</small>
              <b>{done ? elapsed(done.ms) + ' ms' : pending === index && index === 1 && stream ? progress + ' / ' + FRAMES
                : pending === index || (!index && busy) ? (zh ? '运行中' : 'Running') : '—'}</b>
            </li>
          )
        })}
      </ol>
      {phases && <details className="stress-timings">
        <summary>{zh ? '追加耗时明细' : 'Insertion timing'}</summary>
        <dl>{(['normalize', 'project', 'layout', 'model', 'render'] as const).map((key, i) =>
          <div key={key}><dt>{phaseNames[i]}</dt><dd>{elapsed(phases[key])} ms</dd></div>)}</dl>
        <p>{zh ? '总耗时包含等待调度和事件通知，分段仅统计各步骤。' : 'Total time also includes scheduling and events.'}</p>
      </details>}
      {stopped && <p role="alert">{zh ? '测试中止，请重置数据后重试。' : 'Measurement stopped. Reset data to retry.'}</p>}
      <button type="button" className="stress-next" disabled={busy || (!step && !stopped)} onClick={() => void run(!stopped && step < 4 ? step : 0)}>
        {busy && stream && pending === 1 ? (zh ? '逐帧更新中…' : 'Updating…')
          : busy || (!step && !stopped) ? (zh ? '布局中…' : 'Laying out…')
          : !stopped && step < 4 ? next : (zh ? '重新测试' : 'Run again')}
        <span aria-hidden="true">→</span>
      </button>
      {stream ? <p>{zh ? '改名计 12 帧调用总耗时，排除等帧时间。查询累计 100 次，每次双向 2 跳，最多 60 点。'
        : 'Label time sums 12 calls, excluding frame waits. Queries total 100 two-hop searches in both directions, up to 60 nodes each.'}</p>
        : <p>{zh ? '本机耗时从提交数据计至引擎更新完成。布局方式会影响更新策略。' : 'Local time from data submission to engine update. The active layout affects the strategy.'}</p>}
      <a className="stress-link" href={`?lang=${zh ? 'zh' : 'en'}&data=dependency&layers=3&layout=force${light ? '&theme=light' : ''}`}>
        {zh ? '返回服务依赖图' : 'Back to service dependencies'}
      </a>
    </section>
  )
}
