import { relationId } from 'dtjoy-graph/headless'
import type { GraphPlugin } from 'dtjoy-graph/plugins'

export const downstreamPlugin: GraphPlugin = {
  name: 'dependencies',
  install(ctx) {
    ctx.command({
      id: 'dependencies.downstream',
      label: { en: 'Downstream', 'zh-CN': '只看下游' },
      menu: ['node'],
      shortcut: 'Alt+J',
      enabled: (state, target) => target?.kind === 'node' || (!!state.selectedIds.length && !state.filter),
      run({ selectedIds }, target) {
        const roots = target?.kind === 'node' ? [target.id] : selectedIds
        ctx.update({ filter: { roots, direction: 'outgoing', maxHops: 1 } })
      },
    })
    ctx.command({
      id: 'dependencies.endpoints',
      label: { en: 'Select both endpoints', 'zh-CN': '选中连线两端' },
      toolbar: false,
      menu: ['edge'],
      enabled: (state, target) => target?.kind === 'edge' || state.edgeId !== null,
      run({ data, edgeId }, target) {
        const id = target?.kind === 'edge' ? target.id : edgeId
        const edge = data.relations.find(item => relationId(item) === id)
        if (edge) ctx.update({ selectedIds: [edge.source, edge.target] })
      },
    })
    ctx.command({
      id: 'dependencies.reset',
      label: { en: 'Reset filter', 'zh-CN': '清除筛选' },
      menu: ['canvas'],
      enabled: state => !!state.filter,
      run: () => ctx.update({ filter: null }),
    })
  },
}
