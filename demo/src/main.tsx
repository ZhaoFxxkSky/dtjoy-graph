import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import 'dtjoy-graph/react/styles.css'
import './app.css'

// 分开加载两个演示，局部探索无需载入故事数据集与差异插件。
const view = new URLSearchParams(location.search).get('view')
const App = view === 'components'
  ? lazy(() => import('../../examples/workspace/src/Topology'))
  : view === 'explore'
    ? lazy(() => import('./Explorer'))
    : lazy(() => import('./App').then(({ App }) => ({ default: App })))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}><App /></Suspense>
  </StrictMode>,
)
