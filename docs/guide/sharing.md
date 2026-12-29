---
title: 导出图片与演示
description: 用小地图定位节点，在全屏编辑和只读演示间切换，下载完整画布或当前视窗的 PNG、SVG，并在 Vue 和 React 项目中接入图片导出。
---

<script setup>
import SharingDemo from '../.vitepress/demos/SharingDemo.vue'
</script>

# 导出图片与演示

点击「定位支付服务」，拖动小地图中的矩形框调整视窗。再点「导出图片」，对比「完整画布」和「当前视窗」两种构图。

<ClientOnly>
  <SharingDemo />
</ClientOnly>

[打开交易流向和小地图](/playground.md?panel=edge&map=1) · [直接进入演示](/playground.md?panel=edge&mode=present)

这两个链接只指定示例和视图。要让同事继续编辑，请发送[工作区文件](./workspaces.md)。如果页面恢复了本标签页的草稿，先保存草稿，再回到示例。

## 四个常用操作

在配置器里用 `Tab` 将焦点移到画布中的节点，再按下对应字母。焦点在属性输入框或弹窗中时，下面的单键快捷键不会触发。按 `?` 查看快捷键列表。

| 操作 | 按键 | 按钮位置 |
| --- | --- | --- |
| 打开或收起小地图 | `M` | 画布下方的「小地图」 |
| 切换全屏编辑 | `F` | 画布下方的「全屏」 |
| 从全图开始只读演示 | `P` | 画布下方的「演示」 |
| 打开图片预览和下载选项 | `E` | 顶部的「导出图片」 |

### 小地图定位

放大画布后，小地图里的矩形框标出当前视窗。点击小地图上的节点可以让它居中，点击空白处可以移到对应位置，拖动矩形框可以连续平移。定位不会移动节点或改变选区，只读画布也能使用。

小地图获得焦点后，方向键每次平移可见宽度或高度的 20%，按住 `Shift` 时移 60%。用 `+` 或 `=` 放大 1.5 倍，用 `-` 缩小到原来的三分之二。按 `Home` 或 `0` 适应全图，按 `Esc` 停止拖动。

### 全屏编辑

点击「全屏」后仍能使用工具栏和属性面板。浏览器不允许进入原生全屏时，配置器会改用「窗口内全屏」。点击「退出全屏」「返回文档」或按 `Esc` 回到文档。若已经打开弹窗，先关闭弹窗。

## 逐个节点演示

演示从全图开始，默认暂停。用底部的「跳转到节点」选择「支付服务」，再点一条连线，底部就会显示起点和终点。右上角可以放大、缩小、返回全图，或单独打开演示小地图。演示中的选区和视窗独立于编辑器，退出后可以继续原来的编辑。

点击「自动演示」会立即前进一个节点，随后每 4 秒切换一次。播放顺序取自 `data.nodes` 数组，连线方向不影响顺序。到最后一个节点后自动停止，再次播放会从第一个节点开始。手动切换节点、点击或滚动画布、切到其他标签页都会暂停播放。

| 演示按键 | 操作 |
| --- | --- |
| `←` / `→` | 上一个 / 下一个节点 |
| `Home` / `End` | 返回全图 / 跳到最后一个节点 |
| 空格 | 播放或暂停 |
| `Esc` | 退出演示 |

焦点在下拉框或小地图上时，方向键由该控件处理。焦点在按钮上时，空格会触发这个按钮。

## 下载 PNG 或 SVG

1. 在编辑器中调好位置和缩放，点击「导出图片」。首次打开时使用 PNG、完整画布、2× 和画布底色。
2. 选好文件格式和范围。要叠放到幻灯片背景上，可以打开「透明背景」。预览里的棋盘格仅用于标识透明区域。
3. 核对预览下方的宽高、格式和文件大小。填写文件名，点击「下载 PNG」或「下载 SVG」，扩展名会自动添加。

| 需要的效果 | 选择 |
| --- | --- |
| 用在聊天、工单或幻灯片中 | PNG，可选 1×、2×、3×。倍率越高，生成的像素越多。 |
| 放大查看线条和文字 | SVG，保留矢量图形。配置器以 1× 输出。 |
| 展示整张关系图 | 完整画布，按已渲染的图形边界向四周各留 24 个图坐标单位，不受平移和缩放影响。 |
| 保留刚调好的局部构图 | 当前视窗，按画布显示尺寸导出。宽 960、高 540 CSS 像素的视窗选 2× PNG，得到 1920 × 1080 像素。 |

两种格式都输出**静态图**，保留可见的节点、连线、箭头、文字和分组框。工具栏、小地图、选框、辅助线和流动动画都不进入图片。画布底色取纯色，不包含网格。关闭显示的标签或连线不会因选择「完整画布」而重新出现。

::: warning 分享局部内容前
「当前视窗」通过 SVG 的 `viewBox` 限制显示范围。SVG 文件中仍可能包含视窗外的节点和文字。需要排除某些信息时，先从图数据和自定义内容中移除它们，再导出。只需分享可见像素时，可以选择 PNG 并仔细检查预览。
:::

## 在业务项目中导出图片

Vue 和 React 的 `WorkspaceCanvas` 共用独立入口 `dtjoy-graph/workspace-image`，可在服务端导入。实际导出需要浏览器中的 SVG 和已加载的画布样式。等组件完成渲染，再把包含一张画布的 DOM 容器或主 `svg.ec-canvas` 元素传给函数。组件实例、`WorkspaceOverview` 和三维画布不适用。

下面的 TypeScript 函数可以直接用于下载按钮。`exportWorkspaceImage` 返回含有 `blob`、`width` 和 `height` 的对象，下载由调用方触发。

```ts
import {
  exportWorkspaceImage,
  WorkspaceImageError,
  type WorkspaceImageOptions,
  type WorkspaceImageResult,
} from 'dtjoy-graph/workspace-image'

export async function downloadDiagram(target: HTMLElement | SVGSVGElement) {
  const options: WorkspaceImageOptions = {
    format: 'png',
    area: 'viewport',
    scale: 2,
    background: 'transparent',
  }
  try {
    const image: WorkspaceImageResult = await exportWorkspaceImage(target, options)
    const url = URL.createObjectURL(image.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'payment.png'
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
    link.click()
    return image
  } catch (error) {
    if (error instanceof WorkspaceImageError && error.code === 'too-large') {
      throw new Error('图片过大，请降低倍率或改用 SVG。')
    }
    throw error
  }
}
```

### 参数与尺寸

| `WorkspaceImageOptions` 字段 | 默认值 | 可选值与含义 |
| --- | --- | --- |
| `format` | `'png'` | `'png'` 或 `'svg'`。切换格式时请同步修改下载扩展名。 |
| `area` | `'all'` | `'all'` 完整画布，`'viewport'` 当前视窗。 |
| `scale` | `1` | `1`、`2` 或 `3`，对两种格式都生效。API 默认 1×，配置器初始 PNG 为 2×。 |
| `background` | `'canvas'` | `'canvas'` 画布底色，`'transparent'` 透明。 |
| `padding` | `24` | 非负有限数，仅影响 `'all'`，单位为图坐标单位。 |

完整画布的每条边长先加两倍留白，再乘倍率并向上取整。当前视窗的宽高按实际 CSS 尺寸乘倍率并四舍五入。两种方式都不会自动乘以设备像素比。

### 自定义插槽

Vue 的 `#node`、`#badge`、`#edge-label` 和 React 的 `renderNode`、`renderBadge`、`renderEdgeLabel` 建议使用静态 SVG 图元。[按类型扩展](/guide/node-actions.md#按类型扩展节点与连线)绘制的节点内容、路径装饰和连线标签也会导出。支持的图元包括 `g`、`path`、`rect`、`circle`、`ellipse`、`polygon`、`polyline`、`line`、`text` 和 `tspan`。[节点操作栏](/guide/node-actions.md)中的 HTML 控件不会出现在图片中。

导出时会重建图形，只复制受支持的几何、绘制和文字属性。`foreignObject` 中的 HTML、嵌套 SVG、`image`、`use`、外部资源和脚本不会被复制。自定义渐变、滤镜、蒙版等效果也可能丢失。PNG 基于同一份静态 SVG 生成，适用相同限制。SVG 不嵌入字体，跨设备展示时需要保持字形一致可选 PNG。

### 尺寸上限和错误处理

**PNG 放大后的单边不得超过 16,384 像素，宽乘高不得超过 16,777,216 像素。** 例如 4096 × 4096 正好达到总像素上限，7680 × 4320 会超限。SVG 不受这两项 PNG 限制，输出宽高仍须是有效的安全整数。

调用失败时，可读取 `WorkspaceImageError.code` 给用户提示。

| 错误码 | 处理方式 |
| --- | --- |
| `invalid-target` | 检查目标是否仍挂载在文档中，容器内是否有主画布 SVG。 |
| `invalid-options` | 检查格式、范围、倍率、背景和留白。 |
| `empty` | 确认有可见节点，画布和导出区域都有有效宽高。 |
| `too-large` | 降低倍率、缩小导出范围，或将超限的 PNG 改为 SVG。 |
| `unsupported` | 检查浏览器的 SVG 测量能力。若缺少 Canvas 编码能力，可尝试 SVG。 |
| `render-failed` | 降低倍率重试，切换格式并检查自定义图形。 |

接入画布和自定义控件时，可继续查看 [Vue 二维画布](/vue-workspace.zh-CN.md)或 [React 二维画布](/workspace.zh-CN.md)。
