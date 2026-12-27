# 工作区吸附、对齐与等距分布

`snapWorkspace` 用于拖动时预览位置和参考线。`alignWorkspace` 用于用户选中多张卡片后执行一次对齐或分布。两个函数都可以从 `dtjoy-graph/headless` 或主入口导入，可在 Node.js 和浏览器中运行。

## 用不同高度的卡片试一次

每个 `WorkspaceBox` 都以 `x`、`y` 表示中心，以 `w`、`h` 表示实际宽高。把当前可见的卡片放进同一张 Map，所有尺寸和坐标都使用缩放前的画布单位。

```ts
import { alignWorkspace, snapWorkspace, type WorkspaceBox } from 'dtjoy-graph/headless'

const boxes = new Map<string, WorkspaceBox>([
  ['api',     { x: 0,   y: 0,   w: 146, h: 60 }],
  ['payment', { x: 250, y: 110, w: 146, h: 74 }],
  ['ledger',  { x: 560, y: 240, w: 146, h: 60 }],
])

// 画布放大两倍。指针从按下位置向右移动 4 像素，向下移动 242 像素。
const zoom = 2
const ids = ['payment']
const { delta, guides } = snapWorkspace(boxes, ids, { x: 4 / zoom, y: 242 / zoom }, 6 / zoom)
const preview = new Map<string, { x: number, y: number }>()
for (const id of ids) {
  const box = boxes.get(id)!
  preview.set(id, { x: box.x + delta.x, y: box.y + delta.y })
}
console.log(preview.get('payment')) // { x: 252, y: 233 }
console.log(guides) // [{ axis: 'y', value: 270, from: 179, to: 633 }]

// 每次都从原始位置开始。
const all = [...boxes.keys()]
const top = alignWorkspace(boxes, all, 'top')
const byPayment = alignWorkspace(boxes, all, 'top', 'payment')
const row = alignWorkspace(boxes, all, 'distributeX')
console.log(top.get('payment')) // { x: 250, y: 7 }
console.log(byPayment.get('payment')) // { x: 250, y: 110 }
console.log(byPayment.get('ledger')) // { x: 560, y: 103 }
console.log(row.get('payment')) // { x: 280, y: 110 }
```

吸附后，支付和账本的底边都在 `y = 270`。回到原始位置，试试两种顶部对齐方式。

- **按选区对齐**。选区顶边在 `y = -30`，支付卡片的中心移到 `-30 + 74 / 2 = 7`。
- **以支付卡片为基准**。支付卡片保持原位，顶边在 `y = 110 - 74 / 2 = 73`。账本卡片高 60，中心移到 `73 + 60 / 2 = 103`。

在[对齐练习](/playground.md?panel=align)中切换基准，观察哪张卡片保持原位。

## 拖动时显示参考线

指针按下时保存原始 `boxes`。每次移动都从按下位置计算总位移，传给 `snapWorkspace(boxes, ids, delta, tolerance)`。把返回的 `delta` 直接加到每个选中节点的原始中心上，避免在上一次预览上反复累加。拖动结束时提交最后一次预览并清除参考线。

- 默认容差为 6 个画布单位。想在任意缩放下保持 6 像素的吸附范围，可传 `6 / zoom`。容差包含边界，传 0 仍会显示精确重合的参考线。临时关闭吸附时可直接使用原始位移并清空参考线。
- 多选时以全部选中卡片的外接矩形为整体，同一位移保持组内间距。未选中的可见卡片提供候选位置。两个轴分别选择距离最近的匹配，距离相同依次优先中心对中心、同侧边对齐、相对边贴合。再有并列时选更小的参考线坐标，其次选更小的位移。
- 返回的 `WorkspaceSnapResult.guides` 按 x、y 顺序，每轴至多一条。相同位置的同类匹配会合并，范围包含移动后的选区和匹配的目标卡片。

| `WorkspaceGuide.axis` | 起点 | 终点 |
|---|---|---|
| `x`，竖线 | `(value, from)` | `(value, to)` |
| `y`，横线 | `(from, value)` | `(to, value)` |

参考线与节点共用同一个画布变换。没有选中可见节点或没有目标时，返回原位移和空参考线数组。

## 对齐与分布命令

`alignWorkspace(boxes, ids, command, anchorId?: string)` 返回新的 `Map<string, WorkspacePosition>`，包含全部可见节点的中心，沿用 `boxes` 的迭代顺序。未选节点原地保留。若工作区还保存了隐藏节点的位置，请把返回值合并到原坐标表中。

六种对齐命令默认以选区的外接矩形为基准。传入 `anchorId` 时，改用该卡片的实际边界和中心，基准卡片保持原位。若指定的节点不在可见选区内，所有坐标保持不变。两种分布命令始终忽略 `anchorId`。

| `WorkspaceAlignment` | 效果 |
|---|---|
| `left`、`center`、`right` | 对齐左边、水平中心或右边，只改变 x。 |
| `top`、`middle`、`bottom` | 对齐顶边、垂直中心或底边，只改变 y。 |
| `distributeX`、`distributeY` | 沿对应轴均分相邻卡片边缘间的空隙，只移动中间的卡片。 |

分布按原始中心坐标升序排列，中心相同时按节点 id 字符串升序排列。两端卡片保持不动。少于三张卡片或放不下全部卡片时原位返回，空间刚好够用时边缘相贴。对齐和吸附可以让卡片重合，分布只计算选中卡片在指定轴上的间距。若需避让其他节点，请另做碰撞检查。

两个函数都保留输入，忽略重复和当前不可见的 id。坐标和位移必须有限，宽高须为有限正数，容差须为有限非负数。数值越界时抛出 `RangeError`，无效命令或非字符串 id 会触发 `TypeError`。
