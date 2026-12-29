import type { GraphState } from '../graph-instance/index.js'
import type { GraphCommandTarget, GraphPlugin } from '../plugins/types.js'
import { expansionSession } from './session.js'
import type { GraphExpansion, GraphExpansionOptions } from './types.js'

export type { GraphExpansion, GraphExpansionOptions, GraphExpansionRequest, GraphExpansionStatus, GraphFragment } from './types.js'

function root(state: GraphState, target?: GraphCommandTarget) {
  return target?.kind === 'node' ? target.id : state.selectedIds.length === 1 ? state.selectedIds[0] : undefined
}

/** Incrementally load graph fragments from an application-owned data source. */
export function graphExpansionPlugin(options: GraphExpansionOptions): GraphPlugin<GraphExpansion> {
  const { load, canExpand, maxNodes = 60, maxRelations = 200, toolbar = true } = options
  if (!Number.isSafeInteger(maxNodes) || maxNodes < 1 || !Number.isSafeInteger(maxRelations) || maxRelations < 0) {
    throw new RangeError('Invalid graph expansion limits')
  }
  if (typeof load !== 'function' || (canExpand !== undefined && typeof canExpand !== 'function')) {
    throw new TypeError('Expected a graph expansion loader and optional predicate')
  }
  const settings = { load, canExpand, maxNodes, maxRelations }
  return {
    name: 'expansion',
    install(ctx) {
      const { api, eligible, hasWork } = expansionSession(ctx, settings)
      function command(action: 'expand' | 'cancel' | 'collapse', en: string, zh: string, allowed: (id: string) => boolean) {
        ctx.command({
          id: 'expansion.' + action, label: { en, 'zh-CN': zh }, toolbar, menu: ['node'],
          pendingKey: action === 'expand' ? root : undefined,
          enabled(state, target) {
            const id = root(state, target)
            return id !== undefined && allowed(id)
          },
          run(state, target) {
            const id = root(state, target)
            if (id !== undefined) return api[action](id)
          },
        })
      }
      command('expand', 'Load neighbors', '展开邻居', id => api.status(id) !== 'loading' && eligible(id))
      command('cancel', 'Cancel load', '取消加载', id => api.status(id) === 'loading')
      command('collapse', 'Collapse neighbors', '收起邻居', id => api.status(id) === 'expanded')
      ctx.command({
        id: 'expansion.collapseAll', label: { en: 'Collapse all neighbors', 'zh-CN': '收起全部邻居' },
        toolbar: false, menu: ['canvas'], enabled: hasWork, run: api.collapseAll,
      })
      return api
    },
  }
}
