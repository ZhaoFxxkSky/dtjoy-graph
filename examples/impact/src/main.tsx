import { StrictMode, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { impactPath, StrataError, traceImpact, type Strata } from 'dtjoy-graph'
import { pathPlugin, type PathApi } from 'dtjoy-graph/path'
import { NodeSearch, NodeTip, StrataCanvas } from 'dtjoy-graph/react'
import 'dtjoy-graph/react/styles.css'
import { data, nodes } from './data'
import './style.css'

const plugins = [pathPlugin()] as const
const overview = { apps: 0.85, services: 1, tables: 0.85 }
const label = (id: string) => nodes.get(id)?.label ?? id

function App() {
  const [root, setRoot] = useState('payments')
  const [layer, setLayer] = useState('')
  const [chain, setChain] = useState<string[]>([])
  const [search, setSearch] = useState(false)
  const [notice, setNotice] = useState('')
  const graph = useRef<{ strata: Strata, path: PathApi } | null>(null)
  const picker = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLElement>(null)

  // 反向查找使用方。分析只依赖原始数据，文本视图也能使用。
  const result = useMemo(() => traceImpact(data, {
    root, direction: 'incoming', types: ['calls', 'reads'],
  }), [root])
  const direct = result.hits.filter(hit => hit.distance === 1).length

  function locate(id: string, target: string | null = null) {
    setLayer(id)
    setChain([])
    if (!graph.current) return
    const { strata, path } = graph.current
    path.clear()
    strata.select(target)
    if (id) {
      strata.setHero(id)
      strata.shot('layer', { layer: id })
    } else {
      strata.setHeroMix(overview)
      strata.shot('overview')
    }
  }

  function choose(id: string) {
    picker.current?.close()
    setRoot(id)
    locate('', id)
  }

  function showPath(id: string) {
    // impactPath 从变更点出发，逆序后沿实际调用和读取方向播放。
    const ids = impactPath(result, id).reverse()
    setChain(ids)
    setLayer('')
    graph.current?.strata.setHeroMix(overview)
    graph.current?.path.play(ids)
    stage.current?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <main>
      <header>
        <div>
          <div className="brand">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 7 12 2 22 7 12 12Z M2 12 12 17 22 12 M2 17 12 22 22 17" />
            </svg>
            dtjoy-graph
          </div>
          <h1>服务影响分析</h1>
        </div>
        <button className="switch" aria-haspopup="dialog" onClick={() => {
          setSearch(true)
          picker.current?.showModal()
        }}>
          <span>变更节点</span><strong>{label(root)}</strong><code>{root}</code><b>切换节点 ⌄</b>
        </button>
      </header>

      <dialog ref={picker} aria-labelledby="picker-title" onClose={() => setSearch(false)}>
        <div className="row">
          <h2 id="picker-title">选择变更节点</h2>
          <button onClick={() => picker.current?.close()}>关闭</button>
        </div>
        {search && <NodeSearch data={data} locale="zh-CN" autoFocus onPick={hit => choose(hit.id)}
          onDismiss={() => picker.current?.close()} />}
      </dialog>

      <div className="workspace">
        <section className="stage" aria-label="依赖关系" ref={stage}>
          <div className="row toolbar">
            <div role="group" aria-label="按层定位">
              {[{ id: '', name: '全图' }, ...data.layers].map(item =>
                <button key={item.id} aria-pressed={item.id === layer} onClick={() => locate(item.id)}>
                  {item.name}
                </button>
              )}
            </div>
            <small>点击节点切换分析起点</small>
          </div>
          <div className="scene">
            <StrataCanvas data={data} plugins={plugins}
              options={{
                locale: 'zh-CN', navigation: 'story', heroMix: overview, labels: { mode: 'always' },
                theme: { ungrouped: '#72e1cb', tone: { primary: '#445a85', aligned: '#405876' } },
                nodeStyles: { 应用: { shape: 'octa' }, 表: { shape: 'tablet' } },
              }}
              onReady={(strata, [path]) => {
                graph.current = { strata, path }
                return () => { graph.current = null }
              }}
              onSelect={({ node, source }) => {
                if (source === 'pointer' && node) choose(node.id)
              }}
              onError={error => setNotice(error instanceof StrataError && error.code === 'webgl-unavailable'
                ? 'WebGL 不可用，已切换为文本视图。' : '画布初始化失败，已切换为文本视图。')}
              fallback={
                <div className="text-view">
                  <p role="status">{notice}</p>
                  {data.relations.map(({ source, target, type }) => {
                    if (layer && ![source, target].some(id => nodes.get(id)?.layer === layer)) return null
                    return (
                      <div className="edge" key={source + target}>
                        <button onClick={() => choose(source)}>{label(source)}</button>
                        <small>{type === 'calls' ? '调用' : '读取'} →</small>
                        <button onClick={() => choose(target)}>{label(target)}</button>
                      </div>
                    )
                  })}
                </div>
              }>
              <NodeTip />
            </StrataCanvas>
          </div>
          <div className="evidence" aria-live="polite">
            <h2>依赖路径</h2>
            {chain.length ? <strong>{chain.map(label).join(' → ')}</strong>
              : <span>{result.hits.length ? '选择受影响的节点，查看它如何依赖' + label(root) + '。' : '没有可展示的路径。'}</span>}
          </div>
        </section>

        <aside>
          <h2>影响范围</h2>
          <div className="count" aria-live="polite">
            <strong>{result.hits.length}</strong> 个节点
            <span>直接 {direct} · 间接 {result.hits.length - direct}</span>
          </div>
          {!result.hits.length && <p>没有其他节点调用或读取{label(root)}。试试切换到数据层的表。</p>}
          {data.layers.map(item => {
            const hits = result.hits.filter(hit => nodes.get(hit.id)?.layer === item.id)
            if (!hits.length) return null
            return (
              <section key={item.id}>
                <h3>{item.name} · {hits.length}</h3>
                {hits.map(({ id, distance }) =>
                  <button key={id} className="hit" aria-pressed={chain[0] === id} onClick={() => showPath(id)}>
                    {label(id)}
                    <small>{distance === 1 ? '直接依赖' : distance + ' 跳'}</small>
                    <span aria-hidden="true">{notice ? '→' : '▷'}</span>
                  </button>
                )}
              </section>
            )
          })}
        </aside>
      </div>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
