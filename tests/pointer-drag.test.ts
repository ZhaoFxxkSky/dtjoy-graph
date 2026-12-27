import { describe, expect, it, vi } from 'vitest'
import { Pointer, type PointerActions } from '../packages/core/src/engine/pointer'
import type { Looks } from '../packages/core/src/types'

function surface() {
  const handlers = new Map<string, (e: unknown) => void>()
  return {
    handlers,
    addEventListener(type: string, cb: (e: unknown) => void) { handlers.set(type, cb) },
    removeEventListener(type: string) { handlers.delete(type) },
    getBoundingClientRect: () => ({ left: 0, top: 0 } as DOMRect),
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
  }
}

describe('节点拖拽指针路径', () => {
  it('拖动触发 start/move/end，不把它误算成点击', () => {
    const el = surface()
    const start = vi.fn(() => true)
    const move = vi.fn()
    const end = vi.fn()
    const click = vi.fn()
    const actions: PointerActions = { hover: vi.fn(), click, double: vi.fn(), dragStart: start, dragMove: move, dragEnd: end }
    new Pointer(el, () => 0, () => ({}) as Looks, actions)
    el.handlers.get('pointerdown')!({ clientX: 10, clientY: 10, pointerId: 1 })
    el.handlers.get('pointermove')!({ clientX: 30, clientY: 20, pointerId: 1, buttons: 1 })
    el.handlers.get('pointerup')!({ clientX: 30, clientY: 20, pointerId: 1 })
    expect(start).toHaveBeenCalledWith(0)
    expect(move).toHaveBeenCalledWith(30, 20)
    expect(end).toHaveBeenCalledTimes(1)
    expect(click).not.toHaveBeenCalled()
    expect(el.releasePointerCapture).toHaveBeenCalledWith(1)
  })

  it('没有拖动时仍按原规则点击', () => {
    const el = surface()
    const click = vi.fn()
    new Pointer(el, () => 0, () => ({}) as Looks, { hover: vi.fn(), click, double: vi.fn(), dragStart: () => true, dragEnd: vi.fn() })
    el.handlers.get('pointerdown')!({ clientX: 10, clientY: 10, pointerId: 1 })
    el.handlers.get('pointerup')!({ clientX: 10, clientY: 10, pointerId: 1 })
    expect(click).toHaveBeenCalledWith(0)
  })
})
