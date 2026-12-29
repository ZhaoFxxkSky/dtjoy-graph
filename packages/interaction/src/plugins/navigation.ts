import type { GraphNavigation } from '../graph-instance/index.js'
import type { GraphPlugin } from './types.js'

export interface NavigationHistory {
  readonly canBack: boolean
  readonly canForward: boolean
  /** Number of positions including the current one. */
  readonly length: number
  back(): boolean
  forward(): boolean
  /** Forget both directions, keeping the current graph unchanged. */
  clear(): void
}

export interface NavigationHistoryOptions {
  /** Maximum number of previous positions. Default 50. */
  limit?: number
}

// Never retain data or a renderer. A history position belongs to a single source revision family.
function position({ mode, selectedIds, edgeId, filter, collapsedIds }: GraphNavigation): GraphNavigation {
  return { mode, selectedIds, edgeId, filter, collapsedIds }
}

/** Back/forward across viewer or API navigation. Replacing graph data starts a new history. */
export function navigationHistoryPlugin({ limit = 50 }: NavigationHistoryOptions = {}): GraphPlugin<NavigationHistory> {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Expected a positive navigation history limit')
  return {
    name: 'navigation',
    install(ctx) {
      const entries = [position(ctx.getSnapshot())]
      let cursor = 0
      let replay: number | undefined

      function move(delta: number) {
        const target = cursor + delta
        if (!entries[target] || ctx.signal.aborted) return false
        replay = target
        try {
          ctx.update(entries[target])
          return true
        } finally {
          replay = undefined
        }
      }

      ctx.onChange(({ current, changed }) => {
        if (changed.includes('data')) {
          entries.length = 0
          cursor = 0
          entries.push(position(current))
        } else if (replay !== undefined) {
          // Publication has committed even if another subscriber subsequently throws.
          cursor = replay
        } else {
          entries.length = cursor + 1
          entries.push(position(current))
          if (entries.length > limit + 1) entries.shift()
          cursor = entries.length - 1
        }
      })
      ctx.onDispose(() => { entries.length = cursor = 0 })

      const history: NavigationHistory = {
        get canBack() { return cursor > 0 },
        get canForward() { return cursor + 1 < entries.length },
        get length() { return entries.length },
        back: () => move(-1),
        forward: () => move(1),
        clear() {
          if (entries.length < 2) return
          entries.splice(0, entries.length, entries[cursor])
          cursor = 0
          ctx.refresh()
        },
      }
      ctx.command({ id: 'navigation.back', label: { en: 'Back', 'zh-CN': '后退' },
        enabled: () => history.canBack, run: history.back })
      ctx.command({ id: 'navigation.forward', label: { en: 'Forward', 'zh-CN': '前进' },
        enabled: () => history.canForward, run: history.forward })
      return Object.freeze(history)
    },
  }
}
