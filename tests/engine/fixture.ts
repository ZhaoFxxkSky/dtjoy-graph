import { afterEach, beforeEach, vi } from 'vitest'

// 只替换需要 WebGL 的渲染器。数据整理、布局、模型、样式与事件使用真实引擎。

/** 假渲染器记下来的调用 */
export const calls: { name: string; args: unknown[] }[] = []
const record = (name: string) => (...args: unknown[]) => void calls.push({ name, args })

/** 假的画布：记下监听，测试里直接调 */
class FakeCanvas {
  handlers = new Map<string, (e: unknown) => void>()
  style: Record<string, string> = {}
  addEventListener(type: string, cb: (e: unknown) => void) {
    this.handlers.set(type, cb)
  }
  removeEventListener(type: string) {
    this.handlers.delete(type)
  }
  getBoundingClientRect() {
    return { left: 0, top: 0 }
  }
  fire(type: string, e: Record<string, unknown> = {}) {
    this.handlers.get(type)?.({ clientX: 0, clientY: 0, buttons: 0, preventDefault() {}, ...e })
  }
}

/** pick 返回什么：测试里改 */
let picked = -1
export function setPicked(index: number) {
  picked = index
}

vi.mock('../../packages/core/src/renderer/index.js', () => ({
  FLOAT: 0.45,
  StrataRenderer: class {
    gl = { domElement: new FakeCanvas() }
    rig = {
      idleRotate: true,
      fitAspect: 1,
      fitHeight: 1,
      controls: {
        handlers: new Map<string, () => void>(),
        addEventListener(type: string, cb: () => void) {
          this.handlers.set(type, cb)
        },
        target: { x: 0, y: 0, z: 0 },
      },
      camera: { position: { x: 0, y: 0, z: 40 } },
      frame: record('frame'),
      fit: record('fit'),
      fly: record('fly'),
      finishFlight: record('finishFlight'),
    }
    theme: unknown
    constructor(_host: unknown, opts: { theme: unknown }) {
      this.theme = opts.theme
    }
    setBase = record('setBase')
    setLayout = record('setLayout')
    setInset = record('setInset')
    resize() {}
    restore() {}
    dispose() {}
    goalY = () => 0
    goalScale = () => 1
    pick = () => picked
    setTheme = (t: unknown) => {
      this.theme = t
      calls.push({ name: 'setTheme', args: [t] })
    }
  },
}))

export const { Strata } = await import('../../packages/core/src/engine')

beforeEach(() => {
  calls.length = 0
  picked = -1
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())

export const host = {} as HTMLElement
export const canvasOf = (s: InstanceType<typeof Strata>) => (s as unknown as { renderer: { gl: { domElement: FakeCanvas } } }).renderer.gl.domElement
/** 引擎画的那一帧的样子：有了它指针才点得中东西 */
export const primeLooks = (s: InstanceType<typeof Strata>) => ((s as unknown as { core: { looks: unknown } }).core.looks = { nodes: [] })
/** 用户拖了一下镜头（轨道控制的 start） */
export const userMoves = (s: InstanceType<typeof Strata>) =>
  (s as unknown as { renderer: { rig: { controls: { handlers: Map<string, () => void> } } } }).renderer.rig.controls.handlers.get('start')!()
export const indexOfNode = (s: InstanceType<typeof Strata>, id: string) => (s as unknown as { core: { model: { index: Map<string, number> } } }).core.model.index.get(id)!
