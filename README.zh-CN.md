# dtjoy-graph

[组件文档](https://zhaofxxksky.github.io/dtjoy-graph/) · [在线画布](https://zhaofxxksky.github.io/dtjoy-graph/playground.html?panel=business) · [示例中心](https://zhaofxxksky.github.io/dtjoy-graph/examples/) · [下载预览包](https://zhaofxxksky.github.io/dtjoy-graph/guide/installation.html) · [English](README.md)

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

公开预览包可在[安装页](https://zhaofxxksky.github.io/dtjoy-graph/guide/installation.html)下载，尚未发布到 npm。要使用当前源码版本，安装依赖后在仓库根目录运行 `pnpm docs:prepare`，从 `docs/public/downloads/` 取出全量包。把 `.tgz` 放到 Vue 3 或 React 应用根目录，按实际文件名运行安装命令。

```sh
pnpm add ./dtjoy-graph-0.28.0-alpha.0.tgz three@0.187.0
```

下面的 Vue 组件用两层数据表示支付服务写入流水表。React 版和带选择事件的完整示例见[快速开始](https://zhaofxxksky.github.io/dtjoy-graph/guide/quick-start.html)。

```vue
<script setup lang="ts">
import type { StrataData } from 'dtjoy-graph/headless'
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'

const data: StrataData = {
  version: 2,
  layers: [{ id: 'service', name: '服务' }, { id: 'db', name: '数据表' }],
  nodes: [
    { id: 'pay', layer: 'service', label: '支付服务' },
    { id: 'ledger', layer: 'db', label: '支付流水' },
  ],
  relations: [{ id: 'write', source: 'pay', target: 'ledger', label: '写入' }],
}
</script>

<template>
  <WorkspaceCanvas :data="data" locale="zh-CN" light style="height: 360px" />
</template>
```

## 按需选择分包

| 包 | 适用场景 |
| --- | --- |
| [`@dtjoy-graph/core`](packages/core) | 三维引擎、布局、路径与影响分析。`/headless` 可在 Node.js 中运行 |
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

[贡献指南](CONTRIBUTING.md) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/ZhaoFxxkSky/dtjoy-graph/issues)

## 许可证

[MIT](LICENSE) · [第三方许可说明](THIRD_PARTY_NOTICES.md)
