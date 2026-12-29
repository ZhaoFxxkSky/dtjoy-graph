import { layoutSpecFromOptions } from '@dtjoy-graph/layout/internals'
import type { Normalized, Resolved, StrataLayout } from '../types.js'
import type { Core } from './core.js'
import { Expansion, layoutDefaults, rebuildModel } from './expansion.js'
import { applyPins } from './pins.js'

// 等待下一段工作时，旧画面仍可被操作。这里只写临时的 Expansion、模型和样式，不改当前画面。
export function stageModel(c: Core, normal: Normalized, collapsed: Resolved, raw: StrataLayout, groups: Set<string>, stable: boolean) {
  const layout = applyPins(c, raw)
  const spec = JSON.stringify(layoutSpecFromOptions(layoutDefaults(c, collapsed)))
  const expansion = new Expansion(c.expansion.ids, c.expansion.childLimit)
  expansion.collapsedGroups = groups
  expansion.load(normal, collapsed, layout, spec)
  const staged = { ...c, expansion, collapsedGroups: groups }
  const ids = c.expansion.ids
  const previous = c.expansion.baseLayout
  rebuildModel(staged, stable)
  return {
    layout,
    // 展开、语言、颜色、标签或固定位置可能在让出主线程时改变。
    current: () => c.expansion.ids === ids && c.expansion.baseLayout === previous &&
      c.theme === staged.theme && c.locale === staged.locale && c.colorBy === staged.colorBy && c.labels === staged.labels,
    install() {
      c.expansion.load(normal, collapsed, layout, spec)
      c.collapsedGroups = c.expansion.collapsedGroups = groups
      c.model = staged.model
      c.styler = staged.styler
      c.stale = false
    },
  }
}
