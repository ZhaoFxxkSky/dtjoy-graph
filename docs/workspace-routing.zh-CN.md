# 二维工作区的正交连线

## 智能绕行与路线报告

从 0.30 起，两个框架都可以用 `routing="smart"` 绘制圆角绕行路径。命名端口仍从指定位置水平进出，简单通道失败时搜索多次转弯的路线。位置、尺寸或端口变化后，应按新数据重新创建路由器。

```ts
import { createSmartWorkspaceRouter } from 'dtjoy-graph/headless'

const route = createSmartWorkspaceRouter(data, boxes)
for (const edge of data.relations) {
  const { d, points, obstacleIds, blocked } = route(edge)
  // d 可直接传给 SVG path。points 保留倒圆角前的折点。
  if (blocked) console.warn(edge, obstacleIds)
}
```

`obstacleIds` 只记录源、目标中心之间的直线穿过的其他卡片。即使列表为空，端口也可能被挡住。可用 `blocked` 判断是否回退到可能穿过卡片的路径。智能模式不保证连线之间无交叉，也不处理标签相互遮挡。

## 正交折线

在 React 或 Vue 的 `WorkspaceCanvas` 上设置 `routing="orthogonal"`，连线会沿水平和垂直方向绕开可见卡片。默认样式为 `curve`。自行渲染 SVG 或 Canvas 时，可以从 `dtjoy-graph/headless` 或主入口导入 `createWorkspaceRouter`，在浏览器和 Node.js 中计算同样的折线。

## 绕过中间的卡片

`WorkspaceBox` 使用卡片中心 `x`、`y` 和完整宽高 `w`、`h`。坐标、尺寸与分流距离都采用缩放前的画布单位。下例中账单服务和支付服务之间有一张较高的卡片。

```ts
import { createWorkspaceRouter, type WorkspaceBox } from 'dtjoy-graph/headless'

const boxes = new Map<string, WorkspaceBox>([
  ['billing',  { x:   0, y: 0, w: 146, h: 60 }],
  ['gateway',  { x: 240, y: 0, w: 146, h: 74 }],
  ['payments', { x: 480, y: 0, w: 146, h: 60 }],
])

const route = createWorkspaceRouter(boxes)
const request = route('billing', 'payments', -6)
const reply = route('payments', 'billing', 6)
const retry = route('billing', 'billing')

for (const edge of [request, reply, retry]) {
  const { end, angle } = edge
  const transform = `translate(${end.x} ${end.y}) rotate(${angle})`
  console.log(edge.d, transform, edge.x, edge.y, edge.blocked)
}
```

创建路由器时会复制所有卡片的几何数据。每次布局完成后创建一次，同一批卡片上的所有边共用它。节点移动、增删、改变尺寸或显隐后重新创建。只改变相机的缩放和平移时可以继续使用原实例。

## 平行边、反向边与自环

调用 `route(source, target, lane?)` 返回一个 `WorkspaceRoute`。省略 `lane` 时取 0。将端点相同的边放在一组，忽略方向，组内按稳定顺序排列。第 `i` 条边从 0 开始计数，推荐偏移为 `(i - (count - 1) / 2) * 12`。

两条方向相反的边也属于同一组，直接使用 `-6` 和 `6`。偏移方向以画布坐标为准，反转端点时保持传入的符号。偏移过大时，引擎会把连接点压缩到卡片边长以内。自环优先绕过一处空闲拐角，只有一条边可用时会尝试同侧折返。

| 返回字段 | 用法 |
| --- | --- |
| `points` | 按行进方向排列的折点数组，包含起点和终点。可用于 Canvas 绘制、命中测试和计算视口范围。 |
| `d` | 可直接传给 SVG `<path>` 的路径字符串，只包含 `M` 和 `L` 指令。 |
| `end`、`angle` | 箭头尖端和最后一段的方向，单位为度。箭头默认朝右，尖端放在目标卡片外约 3 个画布单位。 |
| `x`、`y` | 标签建议中心，优先选靠近路径中部、有足够空间的水平线段。 |
| `blocked` | 未找到可用路线时为 `true`。仍返回可绘制的折线，可用警示样式标出并提示用户移开卡片。 |

## 适用范围与边界

路由器优先尝试直连、少量折点和同侧绕行。遇到复杂遮挡时，以卡片边界和连接点建立压缩网格，按连续空闲通道进行广度优先搜索。一次创建的路由器最多缓存三个偏移量的网格。它针对局部编辑画布设计，单张搜索网格超过 100 万个交点时会跳过该网格。大图可先提取局部子图再使用。

避障对象是传入的卡片矩形。封闭障碍、重叠端点或过窄通道可能触发回退。连线之间仍可能交叉，标签较长或密集时建议使用实际文字尺寸再做碰撞检查。需要手动整理时可配合[吸附、对齐与等距分布](workspace-align.zh-CN.md)。

卡片 ID 应是字符串。宽高必须大于 0，坐标与尺寸须为绝对值不超过 `Number.MAX_SAFE_INTEGER` 的有限数，且四边能在该坐标精度下区分。无效几何、未知端点或非有限的 `lane` 会抛出 `RangeError`。节点不存在时应先更新卡片集合，避免将已删除节点继续作为端点。
