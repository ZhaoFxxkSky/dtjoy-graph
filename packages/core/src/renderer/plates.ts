import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  NormalBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NoColorSpace,
  Object3D,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  Vector3,
  Vector4,
  type Camera,
  type Texture,
} from 'three'
import { rgb } from '../color.js'
import type { Theme } from '@dtjoy-graph/model'
import type { Fog } from './fog.js'
import type { Ink } from './ink.js'
import type { LayerFrame, Looks } from '../types.js'
import { textTexture } from './text.js'

// 盘面：一片均匀的点阵，是这一层的“地面”。同心圆上等距的小方点，一种颜色，铺满整个盘，近大远小。
// 没有边线：最外两圈的点略亮，盘的轮廓是点出来的。离节点近的点略亮、略带一点那个领域的颜色。
// 点阵下面还有一层极淡的领域底色（烘成一张贴图），幅度很低、很宽，只够让颜色成片的地方有一点呼应。
// 涟漪（路径走到哪、哪里变了）画在点上。
const MAX_RIPPLES = 6

export interface PlateInput {
  index: number
  radius: number
  name: string
  count: number
  /** 点阵的颜色，#rrggbb */
  tone: string
  /** 真实内容形状与边界；缺省保持原来的圆盘 */
  frame?: LayerFrame
  nodes: { x: number; z: number; group: number; weight: number }[]
}

export interface PlatesInput {
  plates: PlateInput[]
  groups: { color: string; name: string; angle: number }[]
  /** 基准层的下标：领域名写在它的盘上 */
  anchor: number
  /** 写领域名的组（groups 的下标，布局的疆域）。不给就按基准层上节点的组 */
  territories?: number[]
  /** 领域名用中性的灰（基准层按别的分组着色时：疆域和颜色说的不是一回事） */
  greyNames?: boolean
  /** 平面布局：所有层共用 plates[0] 这一张盘，它不随任何一层淡出或缩放，涟漪哪一层的都接 */
  shared?: boolean
}

interface Plate {
  index: number
  frame?: LayerFrame
  root: Group
  dots: Points
  /** 只索引该盘点阵实际命中的组。group 保留原图下标，indices 是几何里的点下标。 */
  dotGroups: { group: number; indices: number[] }[]
  dotMat: ShaderMaterial
  /** 点阵当前的整体亮度（缓动中） */
  ground: number
  wash: Mesh | null
  washMat: ShaderMaterial | null
  engraving: Mesh
  engraveMat: MeshBasicMaterial
  /** 交叉过渡前的材质状态；淡出时不再用新模式的 looks 重算 */
  baseVisible: boolean
  engraveBase: number
  names: { yaw: Object3D; mat: MeshBasicMaterial; group: number; color: Color; baseOpacity: number }[]
}

const dotVertex = /* glsl */ `
  attribute vec3 aDot; // 领域下标、靠近节点的程度、径向位置
  attribute vec3 aGroupColor;
  attribute float aGroupEmph;
  uniform vec3 uTone;
  uniform vec3 uNeutralColor;
  uniform float uNeutral;
  uniform float uLayer;
  uniform float uGround;
  uniform float uShrink;
  uniform float uPixel;
  uniform vec4 uRipple[${MAX_RIPPLES}];
  uniform vec3 uRippleColor[${MAX_RIPPLES}];
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uInk;
  varying vec4 vColor;
  void main() {
    float near = aDot.y;
    vec3 c = uTone;
    float emph = 0.0;
    if (aDot.x > -0.5) {
      // 离节点近的点带一点点那个领域的颜色；悬停这个领域时更明显
      emph = aGroupEmph;
      // 纸上的点阵是中性的底子：平时几乎不带领域色，悬停这个领域时才显出来
      c = mix(uTone, aGroupColor, near * (mix(0.28, 0.06, uInk) + 0.55 * emph));
    }
    c = mix(c, uNeutralColor, uNeutral);
    // 最外两圈略亮：盘的轮廓是点出来的
    float rimDots = aDot.z > 0.955 ? 1.45 : 1.0;
    float b = (0.5 + 0.3 * near + 0.5 * emph * near) * (1.0 - 0.2 * aDot.z * aDot.z) * rimDots * mix(mix(0.3, 0.14, uInk), 1.0, uLayer) * mix(0.62, 1.0, uShrink) * smoothstep(0.12, 0.45, uShrink) * uGround;
    // 纸上着墨：颜色不变，明暗放到透明度上
    float strength = clamp(b * 0.72, 0.0, 1.0);
    if (uInk < 0.5) c *= b;
    // 涟漪：一圈从那一点往外扩
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      vec4 r = uRipple[i];
      if (r.w > 0.0) {
        float d = distance(position.xz, r.xy);
        float amp = (1.0 - r.z) * exp(-pow((d - r.z * 10.0) / 0.9, 2.0));
        if (uInk < 0.5) c += uRippleColor[i] * amp * 1.3 * r.w;
        else {
          float k = clamp(amp * 1.3 * r.w, 0.0, 1.0);
          c = mix(c, uRippleColor[i], k);
          strength = max(strength, k);
        }
      }
    }
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float fog = 1.0 - smoothstep(uFogNear, uFogFar, -mv.z) * 0.85;
    vColor = uInk < 0.5 ? vec4(c * fog, 1.0) : vec4(c, strength * fog);
    gl_Position = projectionMatrix * mv;
    // 近大远小。盘被缩小时（配角那一层）点也跟着小一点，不然显得密
    gl_PointSize = clamp((1.7 + 0.7 * near) * uPixel * 100.0 / -mv.z, 1.2 * uPixel, 4.6 * uPixel) * mix(0.72, 1.0, uShrink);
  }`

const dotFragment = /* glsl */ `
  uniform float uInk;
  uniform float uFade;
  varying vec4 vColor;
  void main() {
    // 小方点，边上收一点
    vec2 q = abs(gl_PointCoord - 0.5);
    float a = 1.0 - smoothstep(0.3, 0.5, max(q.x, q.y));
    gl_FragColor = uInk < 0.5 ? vec4(vColor.rgb * a * uFade, 1.0) : vec4(vColor.rgb, (1.0 - pow(1.0 - vColor.a * a, 2.2)) * uFade);
  }`

const washVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`

const washFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uNeutralColor;
  uniform float uNeutral;
  uniform float uLayer;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uInk;
  uniform float uFade;
  uniform float uRect;
  varying vec2 vUv;
  varying float vDepth;
  void main() {
    vec3 c = texture2D(uMap, vUv).rgb;
    if (uInk > 0.5) {
      // 贴图是叠加着画的：最大的分量当浓度，除掉它剩下的是色相。纸上是一片淡淡的水彩
      float m = max(max(c.r, c.g), max(c.b, 1e-4));
      vec3 hue = mix(c / m, uNeutralColor, uNeutral);
      float edgeI = 1.0 - smoothstep(0.34, 0.5, length(vUv - 0.5));
      if (uRect > 0.5) {
        vec2 q = abs(vUv - 0.5) * 2.0;
        edgeI = 1.0 - smoothstep(0.82, 1.0, max(q.x, q.y));
      }
      float fogI = 1.0 - smoothstep(uFogNear, uFogFar, vDepth) * 0.8;
      gl_FragColor = vec4(hue, clamp(m * 0.16, 0.0, 0.14) * edgeI * mix(0.05, 1.0, uLayer) * fogI * uFade);
      return;
    }
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(c, uNeutralColor * l, uNeutral);
    // 朝贴图边缘淡出，看不到方形的边
    if (uRect > 0.5) {
      vec2 q = abs(vUv - 0.5) * 2.0;
      c *= 1.0 - smoothstep(0.82, 1.0, max(q.x, q.y));
    } else c *= 1.0 - smoothstep(0.34, 0.5, length(vUv - 0.5));
    float fog = 1.0 - smoothstep(uFogNear, uFogFar, vDepth) * 0.8;
    gl_FragColor = vec4(c * 0.2 * mix(0.2, 1.0, uLayer) * fog * uFade, 1.0);
  }`

/** 盘面缓存最多留几份：现在的和上一份（全景 ↔ 看变化来回切） */
export const PLATE_CACHE = 2

/** 圆盘沿用原同心点阵；矩形内容按真实边界均匀铺点，包含四边。 */
function dotPoints(p: PlateInput, sp: number): { x: number; z: number; rho: number }[] {
  const out: { x: number; z: number; rho: number }[] = []
  if (p.frame?.shape === 'rect') {
    const { minX, maxX, minZ, maxZ } = p.frame.bounds
    const width = Math.max(maxX - minX, sp)
    const height = Math.max(maxZ - minZ, sp)
    const cols = Math.max(1, Math.ceil(width / (1.35 * sp)))
    const rows = Math.max(1, Math.ceil(height / (1.35 * sp)))
    const cx = (minX + maxX) / 2
    const cz = (minZ + maxZ) / 2
    for (let i = 0; i <= cols; i++) {
      const x = minX + (i / cols) * width
      for (let j = 0; j <= rows; j++) {
        const z = minZ + (j / rows) * height
        const rho = Math.min(1, Math.hypot((x - cx) / (width / 2), (z - cz) / (height / 2)))
        out.push({ x, z, rho })
      }
    }
    return out
  }
  const R = p.radius
  for (let r = 1.0 * sp; r <= R; r += 1.15 * sp) {
    const n = Math.round((2 * Math.PI * r) / (1.05 * sp))
    const off = (r * 7.31) % 1
    for (let i = 0; i < n; i++) {
      const a = ((i + off) / n) * Math.PI * 2
      out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, rho: r / R })
    }
  }
  return out
}

/** 释放一份盘面的几何、材质和贴图（不在场景里的才能放） */
function free({ plates, textures }: { plates: Plate[]; textures: Texture[] }) {
  for (const p of plates) {
    p.dots.geometry.dispose()
    p.dotMat.dispose()
    p.wash?.geometry.dispose()
    p.washMat?.dispose()
    p.engraving.geometry.dispose()
    p.engraveMat.dispose()
    for (const n of p.names) {
      ;(n.yaw.children[0] as Mesh).geometry.dispose()
      n.mat.dispose()
    }
  }
  for (const t of textures) t.dispose()
}

/** 只调整这一组盘的过渡权重；outgoing 的其余材质状态保持切换前那一帧。 */
function fadePlate(p: Plate, weight: number) {
  p.root.visible = p.baseVisible && weight > 0.005
  p.dotMat.uniforms.uFade.value = weight
  if (p.washMat) p.washMat.uniforms.uFade.value = weight
  p.engraveMat.opacity = p.engraveBase * weight
  for (const n of p.names) n.mat.opacity = n.baseOpacity * weight
}

export class Plates {
  // 显式标注不带泛型的 Group：见 renderer/index.ts 的 scene
  readonly group: Group = new Group()
  private plates: Plate[] = []
  private outgoing: Plate[] = []
  private currentInput: PlatesInput | null = null
  private outgoingInput: PlatesInput | null = null
  /** 0 = 新盘全透明，1 = 过渡完成 */
  private transition = 1
  private textures: Texture[] = []
  /** 每份盘面输入建一次：全景 ↔ 变化来回切时直接换，不再重算点阵。只留最近用的 PLATE_CACHE 份（换语言、展开都会出新的一份），挤出去的释放掉 */
  private cache = new Map<PlatesInput, { plates: Plate[]; textures: Texture[] }>()
  private pixel = 1
  /** 现在这份盘面是不是平面布局的共享盘（build 时按输入记下） */
  private shared = false
  private readonly tmp = new Vector3()
  /** 看变化时盘面退成的灰：每帧都要，先建好 */
  private readonly grey: Color

  /** theme、fog：渲染器那一份 */
  constructor(
    private theme: Theme,
    private readonly fog: Fog,
    private readonly ink: Ink,
  ) {
    this.grey = new Color(theme.plate.neutral)
  }

  /** 换主题：缓存的盘面全部作废（下一次 build 按新主题重建），中性灰换掉 */
  setTheme(theme: Theme) {
    this.dispose()
    this.theme = theme
    this.grey.set(theme.plate.neutral)
  }

  build(input: PlatesInput, pixel: number) {
    this.pixel = pixel
    if (input === this.currentInput) {
      for (const p of this.plates) p.dotMat.uniforms.uPixel.value = pixel
      return
    }
    // 新一次切换先结算上一段：场景里最多只有 incoming / outgoing 两组。
    this.finishTransition()
    this.outgoing = this.plates
    this.outgoingInput = this.currentInput
    this.shared = !!input.shared
    let hit = this.cache.get(input)
    if (hit) this.cache.delete(input)
    else {
      this.textures = []
      const previous = this.currentInput
      const sameColors = previous && previous.groups.length === input.groups.length &&
        previous.groups.every((g, i) => g.color === input.groups[i].color)
      const plates = input.plates.map((p, i) => {
        const reuse = sameColors && !p.frame && p === previous.plates[i] ? this.plates[i] : undefined
        return this.buildPlate(p, input, reuse)
      })
      hit = { plates, textures: this.textures }
    }
    // Map 按插入的先后：重新放到最后，最前面的就是最久没用的；还在场景里的两组不能释放。
    this.cache.set(input, hit)
    for (const [key, old] of this.cache) {
      if (this.cache.size <= PLATE_CACHE) break
      if (key === this.currentInput || key === this.outgoingInput || key === input) continue
      this.cache.delete(key)
      free(old)
    }
    this.currentInput = input
    this.plates = hit.plates
    this.textures = hit.textures
    for (const p of this.outgoing) p.dotMat.uniforms.uPixel.value = pixel
    for (const p of this.plates) {
      this.group.add(p.root)
      p.dotMat.uniforms.uPixel.value = pixel
      fadePlate(p, this.outgoing.length ? 0 : 1)
    }
    this.transition = this.outgoing.length ? 0 : 1
  }

  private finishTransition() {
    for (const p of this.outgoing) this.group.remove(p.root)
    this.outgoing = []
    this.outgoingInput = null
    this.transition = 1
    for (const p of this.plates) fadePlate(p, 1)
  }

  setPixel(pixel: number) {
    this.pixel = pixel
    for (const p of [...this.plates, ...this.outgoing]) p.dotMat.uniforms.uPixel.value = pixel
  }

  private dotGeometry(p: PlateInput, sp: number): BufferGeometry {
    // 最近节点用网格查：几千个节点时逐个比会卡住构建
    const CELL = 6 * sp
    const grid = new Map<number, Map<number, PlateInput['nodes']>>()
    for (const nd of p.nodes) {
      const x = Math.floor(nd.x / CELL)
      const z = Math.floor(nd.z / CELL)
      let column = grid.get(x)
      if (!column) grid.set(x, column = new Map())
      const list = column.get(z)
      if (list) list.push(nd)
      else column.set(z, [nd])
    }
    const sigma = 3.3 * sp
    const pos: number[] = []
    const dat: number[] = []
    for (const point of dotPoints(p, sp)) {
      const { x, z, rho } = point
      // 高斯衰减本身只需要距离平方，查找最近节点时也直接比较平方。
      let bestSquared = Infinity
      let bestG = -1
      const cx = Math.floor(x / CELL)
      const cz = Math.floor(z / CELL)
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        const column = grid.get(gx)
        if (!column) continue
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const list = column.get(gz)
          if (!list) continue
          for (const nd of list) {
            const dx = nd.x - x
            const dz = nd.z - z
            const squared = dx * dx + dz * dz
            if (squared < bestSquared) {
              bestSquared = squared
              bestG = nd.group
            }
          }
        }
      }
      const near = bestSquared < Infinity ? Math.exp(-bestSquared / (2 * sigma * sigma)) : 0
      pos.push(x, 0, z)
      dat.push(bestG, near, rho)
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('aDot', new Float32BufferAttribute(dat, 3))
    return geo
  }

  // 颜色是点的静态属性，强调值单独更新。着色器大小和 uniform 用量与全图分组数量无关。
  private dotColors(geo: BufferGeometry, input: PlatesInput, tone: string): Plate['dotGroups'] {
    const dots = geo.getAttribute('aDot')
    const members = new Map<number, number[]>()
    for (let i = 0; i < dots.count; i++) {
      const group = dots.getX(i)
      if (group < 0) continue
      const indices = members.get(group)
      if (indices) indices.push(i)
      else members.set(group, [i])
    }
    const groups: Plate['dotGroups'] = []
    const colors = new Float32Array(dots.count * 3)
    for (const [group, indices] of members) {
      const color = new Color(input.groups[group]?.color ?? tone)
      for (const i of indices) color.toArray(colors, i * 3)
      groups.push({ group, indices })
    }
    geo.setAttribute('aGroupColor', new BufferAttribute(colors, 3))
    geo.setAttribute('aGroupEmph', new BufferAttribute(new Float32Array(dots.count), 1).setUsage(DynamicDrawUsage))
    return groups
  }

  private buildPlate(p: PlateInput, input: PlatesInput, reuse?: Plate): Plate {
    const root = new Group()
    const R = p.radius
    // 换主题时盘面整个重建：混合方式建的时候定
    const light = this.ink.uInk.value > 0.5
    const blending = light ? NormalBlending : AdditiveBlending
    // 大盘面上点距跟着放大，点数不至于爆炸
    const sp = Math.max(1, R / 40)
    // 过渡期间新旧两层并存，只复用静态计算结果。几何、材质、贴图分别创建和释放。
    const geo = reuse ? reuse.dots.geometry.clone() : this.dotGeometry(p, sp)
    // 同一份点阵且配色相同才会走 reuse。下标表只读共享，强调属性随几何独立复制。
    const dotGroups = reuse?.dotGroups ?? this.dotColors(geo, input, p.tone)
    const dotMat = new ShaderMaterial({
      uniforms: {
        uTone: { value: new Color(p.tone) },
        uNeutralColor: { value: new Color(this.theme.plate.neutral) },
        uNeutral: { value: 0 },
        uLayer: { value: 1 },
        uGround: { value: 1 },
        uFade: { value: 1 },
        uShrink: { value: 1 },
        uPixel: { value: this.pixel },
        uRipple: { value: Array.from({ length: MAX_RIPPLES }, () => new Vector4()) },
        uRippleColor: { value: Array.from({ length: MAX_RIPPLES }, () => new Color()) },
        uFogNear: this.fog.uFogNear,
        uFogFar: this.fog.uFogFar,
        uInk: this.ink.uInk,
      },
      vertexShader: dotVertex,
      fragmentShader: dotFragment,
      transparent: true,
      depthWrite: false,
      blending,
    })
    const dots = new Points(geo, dotMat)
    dots.frustumCulled = false
    dots.renderOrder = -1
    root.add(dots)

    const wash = p.nodes.length > 0 ? this.buildWash(p, input, reuse) : null
    if (wash) root.add(wash.mesh)

    // 层名：平铺在盘的前左侧，顺着弧排
    const { texture, aspect } = textTexture(`${p.name}  ·  ${p.count}`, { font: this.theme.font, px: 64, weight: 400, spacing: 14 })
    this.textures.push(texture)
    const h = 1.35 * sp
    const rect = p.frame?.shape === 'rect'
    const geometry = rect ? new PlaneGeometry(h * aspect, h) : arcStrip(R + 1.5 * sp, R + 1.5 * sp + h, Math.PI * 0.64 + (h * aspect) / (R + 1.5 * sp) / 2, Math.PI * 0.64 - (h * aspect) / (R + 1.5 * sp) / 2, 48)
    const engraveMat = new MeshBasicMaterial({ map: texture, color: this.theme.plate.caption, transparent: true, opacity: 0.5, depthWrite: false, blending, side: DoubleSide })
    const engraving = new Mesh(geometry, engraveMat)
    if (rect && p.frame) {
      engraving.rotation.x = -Math.PI / 2
      engraving.position.set(p.frame.bounds.minX + (h * aspect) / 2, 0.02, p.frame.bounds.minZ - 1.5 * sp)
    }
    root.add(engraving)

    // 主图层：圆形疆域名保留原画法；矩形内容不额外叠加分组边框，避免遮挡节点和连线
    const names: Plate['names'] = []
    if (p.index === input.anchor && !rect) {
      const territories = new Set(input.territories ?? p.nodes.map(n => n.group))
      input.groups.forEach((g, gi) => {
        if (!territories.has(gi)) return
        const color = input.greyNames ? this.theme.plate.caption : g.color
        const t = textTexture(g.name, { font: this.theme.font, px: 72, weight: 400, spacing: 26 })
        this.textures.push(t.texture)
        const hh = 1.55 * sp
        const mat = new MeshBasicMaterial({ map: t.texture, color, transparent: true, opacity: 0.3, depthWrite: false, blending, side: DoubleSide })
        const plane = new Mesh(new PlaneGeometry(hh * t.aspect, hh), mat)
        plane.rotation.x = -Math.PI / 2
        const yaw = new Object3D()
        const rr = R * 0.9
        yaw.position.set(Math.cos(g.angle) * rr, 0.02, Math.sin(g.angle) * rr)
        yaw.add(plane)
        root.add(yaw)
        names.push({ yaw, mat, group: gi, color: new Color(color).lerp(new Color(this.theme.highlight), 0.2), baseOpacity: 0.3 })
      })
    }
    return { index: p.index, frame: p.frame, root, dots, dotGroups, dotMat, ground: 1, wash: wash?.mesh ?? null, washMat: wash?.mat ?? null, engraving, engraveMat, baseVisible: true, engraveBase: 0.5, names }
  }

  /** 领域底色：每个节点一团很宽的柔光，按领域着色，叠加着画进一张贴图 */
  private buildWash(p: PlateInput, input: PlatesInput, reuse?: Plate): { mesh: Mesh; mat: ShaderMaterial } {
    const S = 512
    // 贴图比盘大出一圈：光团的边缘落在贴图里面
    const rect = p.frame?.shape === 'rect'
    const bounds = p.frame?.bounds
    const half = p.radius * 1.45
    const halfX = rect && bounds ? Math.max((bounds.maxX - bounds.minX) / 2, 1) : half
    const halfZ = rect && bounds ? Math.max((bounds.maxZ - bounds.minZ) / 2, 1) : half
    const centerX = rect && bounds ? (bounds.minX + bounds.maxX) / 2 : 0
    const centerZ = rect && bounds ? (bounds.minZ + bounds.maxZ) / 2 : 0
    const source = reuse?.washMat?.uniforms.uMap.value as CanvasTexture | undefined
    const canvas = source?.image ?? document.createElement('canvas')
    if (!source) {
      canvas.width = canvas.height = S
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, S, S)
      ctx.globalCompositeOperation = 'lighter'
      const toPxX = (v: number) => ((v - centerX + halfX) / (2 * halfX)) * S
      const toPxZ = (v: number) => ((v - centerZ + halfZ) / (2 * halfZ)) * S
      // 光团的大小不跟盘面放大：节点多了盘面也大了，单位面积上的节点数差不多。再按实际密度把浓度校一下
      const area = rect && bounds ? (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ) : Math.PI * p.radius * p.radius
      const density = p.nodes.length / Math.max(area, 1e-6)
      const alpha = 0.11 * Math.min(1.2, Math.max(0.18, 0.0155 / Math.max(density, 1e-6)))
      // 同一盘上的渐变色只跟分组有关，半径和圆心仍逐节点计算。
      const stops = new Map<number, string[]>()
      for (const n of p.nodes) {
        if (n.group < 0) continue
        let colors = stops.get(n.group)
        if (!colors) {
          const hex = new Color(input.groups[n.group]?.color ?? p.tone).getHex()
          const rgb = `${hex >> 16},${(hex >> 8) & 255},${hex & 255}`
          colors = [1, 0.66, 0.26, 0.06, 0].map((weight) => `rgba(${rgb},${alpha * weight})`)
          stops.set(n.group, colors)
        }
        const px = toPxX(n.x)
        const py = toPxZ(n.z)
        const rr = ((11 * (0.8 + 0.5 * n.weight)) / (2 * Math.sqrt(halfX * halfZ))) * S
        const grad = ctx.createRadialGradient(px, py, 0, px, py, rr)
        // 近似高斯的几级
        for (let i = 0; i < colors.length; i++) grad.addColorStop(i / 4, colors[i])
        ctx.fillStyle = grad
        ctx.fillRect(px - rr, py - rr, rr * 2, rr * 2)
      }
    }
    const texture = new CanvasTexture(canvas)
    // 当线性数据用：按 sRGB 解码的话，淡的地方会被压到看不见
    texture.colorSpace = NoColorSpace
    texture.minFilter = LinearFilter
    texture.generateMipmaps = false
    this.textures.push(texture)
    const mat = new ShaderMaterial({
      uniforms: {
        uMap: { value: texture },
        uNeutralColor: { value: new Color(this.theme.plate.neutral) },
        uNeutral: { value: 0 },
        uLayer: { value: 1 },
        uFade: { value: 1 },
        uRect: { value: rect ? 1 : 0 },
        uFogNear: this.fog.uFogNear,
        uFogFar: this.fog.uFogFar,
        uInk: this.ink.uInk,
      },
      vertexShader: washVertex,
      fragmentShader: washFragment,
      transparent: true,
      depthWrite: false,
      blending: this.ink.uInk.value > 0.5 ? NormalBlending : AdditiveBlending,
      side: DoubleSide,
    })
    const mesh = new Mesh(new PlaneGeometry(halfX * 2, halfZ * 2), mat)
    // 平面躺下后 +y 朝 -z，贴图的 v 又是从下往上：两次反向正好和画布的 z 对上
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(centerX, -0.04, centerZ)
    mesh.frustumCulled = false
    mesh.renderOrder = -2
    return { mesh, mat }
  }

  /** 上下文丢了又还回来：缓存里所有的画布贴图标成要重新上传 */
  touch() {
    for (const { textures } of this.cache.values()) for (const t of textures) t.needsUpdate = true
  }

  /** 每层的高度和缩放（配角那一层缩小） */
  setPose(heights: number[], scales: number[], offsetScale = 1) {
    for (const p of this.plates) {
      const s = scales[p.index] ?? 1
      p.root.position.set((p.frame?.offset?.x ?? 0) * offsetScale, (heights[p.index] ?? 0) * offsetScale, (p.frame?.offset?.z ?? 0) * offsetScale)
      p.root.scale.set(s, 1, s)
      p.dotMat.uniforms.uShrink.value = s
    }
  }

  update(looks: Looks, camera: Camera, dt = 1 / 60, reducedMotion = false) {
    if (this.outgoing.length) {
      this.transition = reducedMotion ? 1 : Math.min(1, this.transition + dt / 0.45)
      const eased = this.transition * this.transition * (3 - 2 * this.transition)
      if (this.transition >= 1) this.finishTransition()
      else for (const p of this.outgoing) fadePlate(p, 1 - eased)
    }
    const weight = this.outgoing.length ? this.transition * this.transition * (3 - 2 * this.transition) : 1
    const neutral = looks.neutral
    const grey = this.grey
    // 平铺的领域名统一朝镜头的前方转：斜看时正着读，俯视时都朝上
    camera.getWorldDirection(this.tmp)
    const yaw = Math.atan2(-this.tmp.x, -this.tmp.z)
    // 平铺在盘面上的字斜着看是压扁的、认不出来：只在从上往下看的时候显出来
    const above = Math.min(1, Math.max(0, (-this.tmp.y - 0.62) / 0.25))
    for (const p of this.plates) {
      const u = p.dotMat.uniforms
      u.uNeutral.value = neutral
      // 隐藏的层：整个盘淡出，淡完就不画了。共享盘不属于任何一层：不淡出不缩放
      const here = this.shared ? 1 : (looks.presence?.[p.index] ?? 1)
      p.baseVisible = here > 0.005
      const lay = this.shared ? 1 : (looks.layers[p.index] ?? 1) * here
      // 点阵的亮度按 dt 缓一缓再跟上，不闪；减少动态效果时直接就位
      p.ground = reducedMotion ? (looks.ground ?? 1) : p.ground + ((looks.ground ?? 1) - p.ground) * Math.min(1, dt * 7.2)
      u.uLayer.value = this.shared ? 1 : (looks.layers[p.index] ?? 1)
      u.uGround.value = p.ground * here
      const emph = p.dots.geometry.getAttribute('aGroupEmph')
      let changed = false
      for (const { group, indices } of p.dotGroups) {
        const value = Math.fround(looks.groups[group] ?? 0)
        if (emph.getX(indices[0]) === value) continue
        for (const i of indices) emph.setX(i, value)
        changed = true
      }
      if (changed) emph.needsUpdate = true
      const rip = u.uRipple.value as Vector4[]
      const ripC = u.uRippleColor.value as Color[]
      let k = 0
      if (!reducedMotion) for (const r of looks.ripples) {
        if ((!this.shared && r.layer !== p.index) || k >= MAX_RIPPLES) continue
        rip[k].x = r.x
        rip[k].y = r.z
        rip[k].z = r.p
        rip[k].w = 1
        const c = rgb(r.color)
        ripC[k].setRGB(c[0], c[1], c[2])
        k++
      }
      for (; k < MAX_RIPPLES; k++) rip[k].w = 0
      if (p.washMat) {
        p.washMat.uniforms.uNeutral.value = neutral
        p.washMat.uniforms.uLayer.value = this.shared ? 1 : (looks.layers[p.index] ?? 1) * here * here
      }
      // 纸上的字要比发光的字重一些才读得出来
      const type = this.ink.uInk.value > 0.5 ? 1.7 : 1
      // 层名只在这层有分量时显出来，聚焦别的层时压得几乎看不见
      p.engraveBase = Math.min(1, 0.5 * type) * Math.pow(lay, 1.5) * above
      for (const n of p.names) {
        n.yaw.rotation.y = yaw
        const e = looks.groups[n.group] ?? 0
        n.baseOpacity = Math.min(1, (0.3 + 0.5 * e) * type) * (1 - neutral * 0.55) * lay * above
        n.mat.color.copy(n.color).lerp(grey, neutral)
      }
      fadePlate(p, weight)
    }
  }

  /** 缓存里有几份盘面（测试用） */
  get cached(): number {
    return this.cache.size
  }

  dispose() {
    for (const entry of this.cache.values()) {
      for (const p of entry.plates) this.group.remove(p.root)
      free(entry)
    }
    this.cache.clear()
    this.plates = []
    this.outgoing = []
    this.currentInput = null
    this.outgoingInput = null
    this.transition = 1
    this.textures = []
  }
}

// 沿圆弧的一条带子：u 从 th0 到 th1，v 从内圈到外圈（字的上方朝盘心）
function arcStrip(r0: number, r1: number, th0: number, th1: number, n: number): BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const a = th0 + (th1 - th0) * t
    pos.push(Math.cos(a) * r0, 0.02, Math.sin(a) * r0, Math.cos(a) * r1, 0.02, Math.sin(a) * r1)
    uv.push(t, 1, t, 0)
    if (i < n) {
      const k = i * 2
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}
