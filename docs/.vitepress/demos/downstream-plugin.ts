import type { GraphPlugin } from 'dtjoy-graph/plugins'

export const downstreamPlugin: GraphPlugin = {
  name: 'dependencies',
  install(ctx) {
    ctx.command({
      id: 'dependencies.downstream',
      label: { en: 'Downstream', 'zh-CN': '只看下游' },
      enabled: state => state.selectedIds.length > 0 && !state.filter,
      run({ selectedIds }) {
        ctx.update({ filter: { roots: selectedIds, direction: 'outgoing', maxHops: 1 } })
      },
    })
    ctx.command({
      id: 'dependencies.reset',
      label: { en: 'Reset filter', 'zh-CN': '清除筛选' },
      enabled: state => !!state.filter,
      run: () => ctx.update({ filter: null }),
    })
  },
}
