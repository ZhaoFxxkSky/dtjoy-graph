# dtjoy-graph

[组件文档](https://zhaofxxksky.github.io/dtjoy-graph/) · [在线画布](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=business) · [示例中心](https://zhaofxxksky.github.io/dtjoy-graph/examples/) · [安装指南](https://zhaofxxksky.github.io/dtjoy-graph/guide/installation.html) · [English](README.md)

**dtjoy-graph 是一套面向 Vue 3、React 和 TypeScript 的开源关系图组件，由 [ZhaoFxxkSky](https://github.com/ZhaoFxxkSky) 独立维护。** 用同一份数据绘制服务拓扑、追踪数据血缘，或在发布前比较两版依赖关系。

[![支付链路中的服务、数据表和销售看板](docs/images/payments-layers.png)](https://zhaofxxksky.github.io/dtjoy-graph/previews/index.html?data=dependency&layers=3&layout=force&lang=zh)

## 从一个实际问题开始

| 想做什么 | 打开示例 | 可以试试 |
| --- | --- | --- |
| 排查导入数据 | [定位练习](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=diagnostics) | 点击错误路径，选中并修正 JSON 中的关系终点和重要度 |
| 批量排列节点 | [对齐练习](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=align) | 以支付服务为基准，点击「垂直居中」，再点「水平等距」 |
| 判断改表会影响哪些服务 | [三维依赖图](https://zhaofxxksky.github.io/dtjoy-graph/previews/index.html?data=dependency&layers=3&layout=force&lang=zh) | 分析支付表的影响，沿账单服务追踪到销售看板 |
| 做一张服务监控图 | [业务卡片](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=business) | 把支付服务的延迟从 382ms 改为 68ms，再切换状态 |
| 搭建可编辑的流程 | [节点素材库](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=palette) | 拖入节点，设置输入和输出端口，导出 Vue 或 React 源码 |
| 分享当前方案 | [画布配置器](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=edge&map=1) | 设置连线动画和分组框，保存工作区或导出 PNG、SVG |

## 接入现有应用

当前版本尚未发布到 npm。现在可直接试用[在线画布](https://zhaofxxksky.github.io/dtjoy-graph/playground.html)，发布后在项目中运行以下命令。

```sh
pnpm add dtjoy-graph three@0.187.0
```

Vue 和 React 使用同一份数据。将下面的内容保存为 `data.ts`，然后选择与你的项目对应的组件。

```ts
import type { StrataData } from 'dtjoy-graph/headless'

export const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '服务' }, { id: 'db', name: '数据表' }],
  nodes: [
    { id: 'pay', layer: 'service', label: '支付服务' },
    { id: 'ledger', layer: 'db', label: '支付流水' },
  ],
  relations: [{ id: 'write', source: 'pay', target: 'ledger', label: '写入' }],
}
```

### Vue

```vue
<script setup lang="ts">
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
import { data } from './data'
</script>

<template>
  <WorkspaceCanvas :data="data" locale="zh-CN" light style="height: 360px" />
</template>
```

### React

```tsx
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
import { data } from './data'

export default function App() {
  return <WorkspaceCanvas data={data} locale="zh-CN" light style={{ height: 360 }} />
}
```

需要编辑图时，可使用 [GraphCanvas](docs/components/graph.md) 和[工作区编辑器](docs/guide/graph-containers.md#统一撤销与重做)。[工作区会话](docs/guide/workspace-session.md)支持 HTTP 或 IndexedDB 存储、自动保存、冲突合并和草稿恢复。开启[版本历史](docs/guide/workspace-versions.md)后，可以预览和还原旧版，支持撤销。

## 按需选择分包

| 包 | 适用场景 |
| --- | --- |
| [`@dtjoy-graph/model`](packages/model) | 图数据类型、校验和标准化，无运行时依赖 |
| [`@dtjoy-graph/algorithm`](packages/algorithm) | 路径、环路、邻域和影响分析，只依赖数据模型 |
| [`@dtjoy-graph/layout`](packages/layout) | 二维和多层布局。`/workspace` 提供二维排版、对齐和重叠整理 |
| [`@dtjoy-graph/interaction`](packages/interaction) | 共享图实例、视图快照和收藏，`/gestures` 提供独立手势绑定 |
| [`@dtjoy-graph/editor`](packages/editor) | 批量编辑、撤销与重做、增量更新和连线校验 |
| [`@dtjoy-graph/core`](packages/core) | 三维引擎、工作区数据和插件。`/headless` 保留完整计算接口 |
| [`@dtjoy-graph/vue`](packages/vue) | Vue 3 二维画布、全图总览和三维图谱 |
| [`@dtjoy-graph/react`](packages/react) | React 画布、三维图谱、路径回放和差异面板 |
| [`@dtjoy-graph/workspace-image`](packages/workspace-image) | 在浏览器中将工作区导出为 PNG 或 SVG |

按[分包安装指南](https://zhaofxxksky.github.io/dtjoy-graph/guide/packages.html)安装所需的包。同一应用建议统一使用分包或全量包。二维画布可在没有 WebGL 的环境中使用。

[数据格式](https://zhaofxxksky.github.io/dtjoy-graph/data.zh-CN.html) · [连线规则](https://zhaofxxksky.github.io/dtjoy-graph/guide/connections.html) · [端口与改接](https://zhaofxxksky.github.io/dtjoy-graph/guide/ports.html) · [版本同步](https://zhaofxxksky.github.io/dtjoy-graph/workspace-sync.zh-CN.html) · [API 参考](https://zhaofxxksky.github.io/dtjoy-graph/reference/)

## 本地开发

使用 Node.js 24 和 pnpm 11.25.0。

```sh
git clone https://github.com/ZhaoFxxkSky/dtjoy-graph.git
cd dtjoy-graph
pnpm install --frozen-lockfile
pnpm docs:dev
```

`pnpm dev` 启动独立演示应用。`pnpm check` 检查类型、单元测试、打包结果和示例。合并到 `main` 后，GitHub Actions 自动构建并部署 VitePress 站点。

发布前运行 [`pnpm verify:release`](CONTRIBUTING.md#release-check)。它会在独立目录中安装依赖，测试真实安装包、示例和文档，并在 `artifacts/release-check.json` 写入本地报告。

[安全问题](SECURITY.md) · [贡献指南](CONTRIBUTING.md) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/ZhaoFxxkSky/dtjoy-graph/issues)

## 许可证

[MIT](LICENSE) · [第三方许可说明](THIRD_PARTY_NOTICES.md)
