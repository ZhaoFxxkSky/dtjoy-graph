import { describe, expect, it, vi } from 'vitest'
import {
  createGraphWorkspace, createWorkspaceMetricStore, workspaceMetricCard,
  type StrataData, type WorkspaceMetric, type WorkspaceMetricUpdate,
} from 'dtjoy-graph/headless'
import { paintMetric } from '../packages/core/src/bindings/graph/metric'
import type { NodeLook } from '../packages/core/src/types'

const data: StrataData = {
  version:2, layers:[{id:'app',name:'Applications'}],
  nodes:[{id:'a',label:'Order',layer:'app'}, {id:'b',label:'Stock',layer:'app'}],
  relations:[],
}

describe('live node metrics', () => {
  it('publishes the highest sequence per node once and preserves old snapshots', () => {
    const saved = createGraphWorkspace(data,{})
    const store = createWorkspaceMetricStore(data)
    const listen = vi.fn()
    const off = store.subscribe(listen)
    const initial = store.getSnapshot()
    expect(store.apply([])).toBe(initial)
    const first = store.apply([
      {id:'a',seq:2,value:20}, {id:'b',seq:0,value:0},
      {id:'a',seq:4,value:' 54 ms ',label:' P95 ',tone:'warning'},
      {id:'a',seq:4,value:87}, {id:'a',seq:3,value:33},
    ])
    expect(initial.get('a')).toBeUndefined()
    expect(first.changedIds).toEqual(['a','b'])
    expect(first.get('a')).toEqual({seq:4,value:'54 ms',label:'P95',tone:'warning'})
    expect(first.get('b')).toEqual({seq:0,value:0,tone:'neutral'})
    expect([first,first.changedIds,first.get('a')].every(Object.isFrozen)).toBe(true)
    expect(store.apply([{id:'b',seq:0,value:1}])).toBe(first)
    expect(listen).toHaveBeenCalledTimes(1)
    off()
    const cleared = store.apply([{id:'a',seq:5,value:null}])
    expect(cleared.get('b')).toBe(first.get('b'))
    expect(cleared.get('a')).toBeUndefined()
    expect(first.get('a')?.value).toBe('54 ms')
    expect(store.apply([{id:'a',seq:4,value:123}])).toBe(cleared)
    expect(store.apply([{id:'a',seq:6,value:1}]).revision).toBe(3)
    expect(listen).toHaveBeenCalledTimes(1)
    expect(createGraphWorkspace(data,{})).toEqual(saved)
  })

  it('rejects an invalid batch without advancing sequences or invoking getters', () => {
    const store = createWorkspaceMetricStore(data)
    const listen = vi.fn()
    store.subscribe(listen)
    const getter = vi.fn()
    const row = {id:'a',seq:1,value:42}
    for (const invalid of [
      {seq:-1}, {seq:1.5}, {seq:Number.MAX_SAFE_INTEGER+1}, {id:'missing'}, {tone:'error'}, {tone:null},
      {value:Infinity}, {value:NaN}, {value:' '}, {value:'x'.repeat(65)}, {label:'x'.repeat(13)}, {label:'x\ny'},
    ]) {
      expect(() => store.apply([row,{...row,...invalid} as WorkspaceMetricUpdate])).toThrow()
    }
    expect(() => store.apply([row,{...row,get value(){ return getter() }}])).toThrow()
    expect(getter).not.toHaveBeenCalled()
    expect(listen).not.toHaveBeenCalled()
    expect(store.apply([row]).revision).toBe(1)
    expect(() => createWorkspaceMetricStore({nodes:[data.nodes[0],data.nodes[0]]})).toThrow()
  })

  it('notifies the remaining listeners if another listener fails or tries to publish recursively', () => {
    const store = createWorkspaceMetricStore(data)
    const nested = store.subscribe(() => store.apply([]))
    const listen = vi.fn()
    store.subscribe(listen)
    expect(() => store.apply([{id:'a',seq:1,value:0}])).toThrow(AggregateError)
    expect(listen).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().get('a')?.value).toBe(0)
    nested()
    expect(store.apply([{id:'a',seq:2,value:null}]).revision).toBe(2)
  })

  it('formats the card for each locale and respects reduced motion and alert lifetime in 3D', () => {
    const sample: WorkspaceMetric = {seq:1,tone:'danger',value:400}
    expect(workspaceMetricCard(sample,'zh-CN')).toEqual({tone:'danger',metricLabel:'指标',metricValue:'400',status:'异常'})
    expect(workspaceMetricCard({...sample,tone:'success',label:'P95'})).toMatchObject({metricLabel:'P95',status:'OK'})
    const node = {} as NodeLook
    function frame(time: number, metric?: WorkspaceMetric, reduced = false) {
      Object.assign(node,{pulse:0,label:{text:'Order',priority:0,alpha:0}})
      paintMetric(node,metric,true,reduced,time)
      return node.pulse
    }
    expect(frame(0,sample)).toBe(0)
    expect(node.label).toMatchObject({text:'Order · 400',priority:100,alpha:1})
    expect(frame(750,{...sample,seq:2,value:450})).toBe(.5)
    expect(frame(900,sample,true)).toBe(0)
    expect(frame(4800,sample)).toBe(0)
    expect(frame(5000,{...sample,tone:'warning'})).toBe(0)
    expect(frame(5750,{...sample,tone:'warning'})).toBe(.5)
    expect(frame(6000)).toBe(0)
    expect(node.label?.text).toBe('Order')
  })
})
