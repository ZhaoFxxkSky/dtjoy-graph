import type { StrataContext, StrataPlugin } from './plugin.js'

export interface ImpactBadgesApi {
  /** Count distinct hidden hits at each folded representative. Pass original node IDs. */
  show(ids: readonly string[]): void
  /** Restore the ordinary labels. Replacing the graph also clears these counts. */
  clear(): void
}

/** Adds per-layer hit counts to folded nodes without changing the graph or the active path. */
export function impactBadgesPlugin(): StrataPlugin<ImpactBadgesApi> {
  return { name: 'impact-badges', install }
}

function install(ctx: StrataContext): ImpactBadgesApi {
  let ids = new Set<string>()
  let previous: StrataContext['model'] = null
  const labels = new Map<number, string>()

  const clear = () => {
    ids.clear()
    labels.clear()
    previous = null
  }
  ctx.onDispose(clear)
  ctx.onChange(change => {
    if (change === 'data') clear()
  })
  ctx.on('locale', () => { previous = null })

  // A new model can fold several layers into different representatives of the same group.
  const update = (model: NonNullable<StrataContext['model']>) => {
    const counts = new Map<number, number>()
    const zh = ctx.locale.toLowerCase().startsWith('zh')
    for (const id of ids) {
      const index = ctx.indexOf(id)
      if (index < 0 || model.base.nodes[index].id === id) continue
      counts.set(index, (counts.get(index) ?? 0) + 1)
    }
    labels.clear()
    for (const [index, n] of counts) labels.set(index, zh ? `命中 ${n}` : n === 1 ? '1 hit' : `${n} hits`)
    previous = model
  }

  ctx.overlay({
    paint(looks) {
      if (!ids.size || !ctx.model) return
      if (ctx.model !== previous) update(ctx.model)
      for (const [index, text] of labels) {
        const node = looks.nodes[index]
        if (!node?.label || ctx.hidden.has(node.layer)) continue
        node.badge = text
        node.label.alpha = Math.max(node.label.alpha, 0.9)
        node.label.priority = Math.max(node.label.priority, 1.2)
      }
    },
  })
  return {
    show(next) {
      if (ctx.disposed) return
      clear()
      ids = new Set(next)
    },
    clear,
  }
}
