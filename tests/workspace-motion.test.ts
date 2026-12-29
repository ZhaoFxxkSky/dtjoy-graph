import { describe, expect, it, vi } from 'vitest'
import type { StrataData } from '@dtjoy-graph/model'
import {
  attachWorkspaceMotion, watchWorkspaceMotion, workspaceFlow, workspaceTransition, type WorkspaceMotionFrame,
} from '../packages/core/src/bindings/workspace-motion'

function scene() {
  let now = 0, serial = 0
  const jobs = new Map<number, FrameRequestCallback>()
  const win = {
    performance: {now: () => now},
    requestAnimationFrame: (fn: FrameRequestCallback) => { jobs.set(++serial, fn); return serial },
    cancelAnimationFrame: (key: number) => jobs.delete(key),
  }
  const host = Object.assign(new EventTarget(), {
    ownerDocument:{defaultView:win}, isConnected:true,
    querySelectorAll: () => [], querySelector: () => null,
    setAttribute:vi.fn(), removeAttribute:vi.fn(),
  })
  const paint = vi.fn<(frame?: WorkspaceMotionFrame) => void>()
  const driver = attachWorkspaceMotion(host as unknown as SVGSVGElement, paint)
  const current = () => paint.mock.calls.at(-1)?.[0]
  function tick(t: number) {
    now = t
    const pending = [...jobs.values()]
    jobs.clear()
    for (const cb of pending) cb(t)
  }
  return {host, driver, tick, current, jobs}
}

const at = (x: number) => new Map([['a', {x, y:10}]])
const chain: StrataData = {
  version: 2, layers: [{ id: 'app', name: 'App' }],
  nodes: ['c', 'b', 'a', 'alone'].map(id => ({ id, label: id, layer: 'app', parent: id === 'c' ? 'b' : undefined })),
  relations: [{ source: 'b', target: 'a' }],
}

describe('canvas motion', () => {
  it('starts a new chain at its nearest surviving neighbor, leaving disconnected additions in place', () => {
    const { driver, current, tick } = scene()
    const to = at(10).set('c', { x: 210, y: 210 }).set('b', { x: 110, y: 10 }).set('alone', { x: -80, y: 5 })
    driver.update(at(10), {}, '', false, chain)
    driver.update(to, {}, '', false, chain)
    expect(current()?.points.get('c')).toEqual({ x: 10, y: 10 })
    expect(current()?.points.get('alone')).toEqual(to.get('alone'))
    tick(160)
    expect(current()?.points.get('a')).toEqual({ x: 10, y: 10 })
    expect(current()?.points.get('b')).toEqual({ x: 60, y: 10 })
    expect(current()?.points.get('c')).toEqual({ x: 110, y: 110 })
    // Remove mid-flight. Keep only camera bounds, never a stale live node.
    driver.update(at(10), {}, '', false, chain)
    expect(current()?.points).toEqual(at(10))
    expect(current()?.fit?.get('c')).toEqual({ x: 110, y: 110 })
    tick(320)
    expect(current()?.fit?.get('c')).toEqual({ x: 60, y: 60 })
    tick(480)
    expect(current()).toBeUndefined()
  })

  it('retargets a second batch from the visible neighbor and honors disabled membership effects', () => {
    const { driver, current, tick, jobs } = scene()
    const first = at(0).set('b', { x: 200, y: 10 })
    driver.update(at(0), {}, '', false, chain)
    driver.update(first, {}, '', false, chain)
    tick(160)
    driver.update(new Map(first).set('c', { x: 300, y: 10 }), {}, '', false, chain)
    expect(current()?.points.get('c')).toEqual({ x: 100, y: 10 })
    driver.update(at(0), { exit: 0 }, '', false, chain)
    driver.update(first, { enter: 0 }, '', false, chain)
    expect(jobs.size).toBe(0)
    expect(current()).toBeUndefined()
  })

  it('skips initial paint and interpolates only shared nodes without mutating the destination', () => {
    const {driver, current, tick, jobs} = scene()
    const from = at(-100)
    const target = at(100).set('b', {x:0, y:200})
    driver.update(from, {}, '', false)
    expect(jobs.size).toBe(0)
    driver.update(target, {}, '', false)
    tick(160)
    expect(current()?.points.get('a')).toEqual({x:0,y:10})
    expect(current()?.points.get('b')).toEqual({x:0,y:200})
    expect(target.get('a')?.x).toBe(100)
    expect(from.get('a')?.x).toBe(-100)
    tick(320)
    expect(current()).toBeUndefined()
    expect(jobs.size).toBe(0)
  })

  it('retargets from the visible position and preserves elapsed time for equivalent replacement maps', () => {
    const {driver, current, tick, jobs} = scene()
    const update = (x: number) => driver.update(at(x), {layout:100}, '', false)
    update(0)
    update(100)
    tick(50)
    expect(current()?.points.get('a')?.x).toBe(50)
    update(-50)
    expect(current()?.points.get('a')?.x).toBe(50)
    tick(100)
    expect(current()?.points.get('a')?.x).toBe(0)
    const replacement = at(-50)
    driver.update(replacement, {layout:100}, '', false)
    expect(current()?.target).toBe(replacement)
    expect(jobs.size).toBe(1)
    tick(150)
    expect(jobs.size).toBe(0)
    expect(current()).toBeUndefined()
  })

  it.each(['pointerdown','wheel','keydown'])('settles immediately on %s and cancels pending work on disposal', event => {
    const {driver, host, jobs, current} = scene()
    driver.update(at(0), {}, '', false)
    driver.update(at(90), {}, '', false)
    host.dispatchEvent(new Event(event))
    expect(current()).toBeUndefined()
    expect(jobs.size).toBe(0)
    driver.update(at(120), {}, '', false)
    expect(jobs.size).toBe(1)
    driver.dispose()
    expect(jobs.size).toBe(0)
    expect(host.removeAttribute).toHaveBeenCalledWith('data-moving')
  })

  it('skips editing, fold changes and invalid durations', () => {
    const {driver, jobs} = scene()
    driver.update(at(0), {}, '', false)
    driver.update(at(10), {}, '', true)
    driver.update(at(20), {}, 'fold', false)
    for (const layout of [0, -10, NaN, Infinity]) {
      driver.update(at(40), {layout}, 'fold', false)
      expect(jobs.size).toBe(0)
    }
  })

  it('combines mode overrides with the existing transition and allows independent flow control', () => {
    expect(workspaceTransition(undefined)).toBeUndefined()
    expect(workspaceTransition({transition:350})).toEqual({duration:350})
    expect(workspaceTransition({transition:350}, {duration:120})).toEqual({duration:120})
    expect(workspaceTransition(false, {duration:750})).toEqual({duration:0})
    expect(workspaceFlow()).toBe(true)
    expect(workspaceFlow(false)).toBe(false)
    expect(workspaceFlow({layout:200, flow:false})).toBe(false)
  })

  it('respects live reduced motion and leaves user-owned animations alone', () => {
    const media = Object.assign(new EventTarget(), {matches:false})
    const fold = { id:'ec-expand', cancel:vi.fn() }
    const custom = { id:'custom', cancel:vi.fn() }
    const svg = {
      ownerDocument:{defaultView:{matchMedia: () => media}},
      getAnimations: () => [fold, custom],
    } as unknown as SVGSVGElement
    const allowed = vi.fn()
    const cleanup = watchWorkspaceMotion(svg, false, allowed)
    expect(allowed).toHaveBeenLastCalledWith(true)
    media.matches = true
    media.dispatchEvent(new Event('change'))
    expect(allowed).toHaveBeenLastCalledWith(false)
    expect(fold.cancel).toHaveBeenCalledOnce()
    expect(custom.cancel).not.toHaveBeenCalled()
    cleanup()
    media.dispatchEvent(new Event('change'))
    expect(allowed).toHaveBeenCalledTimes(2)
  })
})
