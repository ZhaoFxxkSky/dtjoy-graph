import { describe, expect, it, vi } from 'vitest'
import { attachGraphGestures } from '@dtjoy-graph/interaction/gestures'

function surface(wheel = true) {
  const capture = new Set<number>()
  const element = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left:10, top:20, height:400 }),
    setPointerCapture: (id: number) => capture.add(id),
    hasPointerCapture: (id: number) => capture.has(id),
    releasePointerCapture: (id: number) => capture.delete(id),
  })
  const onTransform = vi.fn(), onTap = vi.fn(), onActiveChange = vi.fn()
  const handle = attachGraphGestures(element as unknown as SVGElement, { onTransform, onTap, onActiveChange, wheel })
  function fire(type: string, pointerId: number, x: number, y = 0, init = {}) {
    const event = Object.assign(new Event(type, { cancelable:true }), {
      pointerId, button:0, clientX:x + 10, clientY:y + 20, ...init,
    })
    element.dispatchEvent(event)
    return event
  }
  return { onTransform, onTap, onActiveChange, fire, capture, ...handle }
}

describe('attachGraphGestures', () => {
  it('reports taps in local CSS pixels and ignores non-primary buttons and cancelled taps', () => {
    const { fire, onTap, onTransform } = surface()
    fire('pointerdown', 3, 7, 0, { button:2 })
    fire('pointerup', 3, 7)
    fire('pointerdown', 4, 9)
    fire('pointercancel', 4, 9)
    fire('pointerdown', 5, 8, 12)
    fire('pointermove', 5, 9, 12)
    const release = fire('pointerup', 5, 9, 12)
    expect(onTransform).not.toHaveBeenCalled()
    expect(onTap).toHaveBeenCalledExactlyOnceWith({ x:8, y:12 }, release)
  })

  it('moves from pan through pinch and back to pan without a jump or a false tap', () => {
    const { fire, onTransform, onActiveChange, onTap } = surface()
    fire('pointerdown', 1, 0)
    fire('pointermove', 1, 10)
    fire('pointerdown', 2, 20)
    fire('pointerdown', 3, 80)
    fire('pointermove', 3, 40)
    fire('pointermove', 2, 30)
    fire('lostpointercapture', 1, 10)
    fire('pointermove', 2, 34)
    fire('pointerup', 2, 34)
    expect(onTransform.mock.calls).toEqual([
      [1, { x:0, y:0 }, { x:10, y:0 }],
      [2, { x:15, y:0 }, { x:20, y:0 }],
      [1, { x:30, y:0 }, { x:34, y:0 }],
    ])
    expect(onActiveChange.mock.calls).toEqual([[true], [false]])
    expect(onTap).not.toHaveBeenCalled()
  })

  it('normalizes wheel units, limits the zoom and allows the page to own scrolling', () => {
    const { fire, onTransform } = surface()
    expect(fire('wheel', 0, 1, 9, { deltaMode:1, deltaY:-1 }).defaultPrevented).toBe(true)
    expect(onTransform).toHaveBeenCalledWith(Math.exp(0.04), { x:1, y:9 }, { x:1, y:9 })
    fire('wheel', 0, 0, 0, { deltaMode:2, deltaY:5 })
    expect(onTransform.mock.calls[1][0]).toBe(Math.exp(-0.7))
    expect(surface(false).fire('wheel', 0, 0).defaultPrevented).toBe(false)
  })

  it('releases captures on cancel, remains reusable and removes listeners on disposal', () => {
    const { fire, cancel, dispose, capture, onTap, onActiveChange } = surface()
    fire('pointerdown', 1, 0)
    fire('pointerdown', 2, 4)
    cancel()
    expect(capture.size).toBe(0)
    fire('pointerup', 1, 0)
    fire('pointerdown', 3, 6)
    expect(capture.has(3)).toBe(true)
    dispose()
    dispose()
    fire('pointerdown', 4, 7)
    expect(capture.size).toBe(0)
    expect(onTap).not.toHaveBeenCalled()
    expect(onActiveChange.mock.calls).toEqual([[true], [false], [true], [false]])
  })
})
