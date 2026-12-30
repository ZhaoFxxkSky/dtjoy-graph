# 安装组件

在已有的 Vue 3 或 React 项目中使用 `dtjoy-graph`。只需要某个框架、图分析或图片导出时，可以[按需安装分包](./packages.md)。

::: info 发布状态
当前版本尚未发布到 npm。下方安装命令供发布后使用。现在可以直接[试用第一张图](./quick-start.md)或[打开画布配置器](/playground.md)。
:::

## 安装依赖

::: code-group

```sh [pnpm]
pnpm add dtjoy-graph three@0.187.0
```

```sh [npm]
npm install dtjoy-graph three@0.187.0
```

:::

全量包将 `three` 声明为同级依赖。项目已有[兼容版本](#已有项目的版本要求)时，可去掉命令中的 `three@0.187.0`。二维画布与图分析在运行时不会加载它。

<details id="准备一个空项目" class="details custom-block">
<summary>还没有项目？用 Vite 创建一个</summary>

建议使用 Node.js 24。选一个 TypeScript 模板，创建项目后先进入目录，稍后再启动开发服务器。

::: code-group

```sh [Vue]
npm create vite@latest billing-graph -- --template vue-ts
cd billing-graph
```

```sh [React]
npm create vite@latest billing-graph -- --template react-ts
cd billing-graph
```

:::

</details>

## 引入组件

选择框架，导入画布及对应样式。每个应用只需加载一次样式。

::: code-group

```ts [Vue]
import { WorkspaceCanvas } from 'dtjoy-graph/vue/workspace'
import 'dtjoy-graph/vue/workspace.css'
```

```ts [React]
import { WorkspaceCanvas } from 'dtjoy-graph/react/workspace'
import 'dtjoy-graph/react/workspace.css'
```

:::

[画出第一张图 →](./quick-start.md)　查看完整的 Vue 和 React 示例，试试节点选择和数据替换。

## 已有项目的版本要求

| 使用场景 | 依赖 |
| --- | --- |
| 全量包 | `three` 版本大于等于 0.154.0 且低于 0.200.0 |
| Vue 组件 | `vue` 3.5 或更高的 3.x 版本 |
| React 组件 | `react` 与 `react-dom` 18 或 19，二者保持相同主版本 |
| 三维 TypeScript 项目 | 建议安装与 `three` 版本一致的 `@types/three` |
| 两版语义对比插件 | 按需安装 `@kgdiff/core`、`@kgdiff/scene`、`@kgdiff/compute`，版本范围均为 `^0.12.3` |

Vue 和 React 依赖可按项目选装。组件包自带类型声明，Vite 项目建议使用 `moduleResolution: "bundler"`。样式按组件入口单独引入，具体路径见[选择组件](/guide/choosing.md)。

使用 Vue 3.5.44 时建议使用 TypeScript 5.4.5 或更高版本。TypeScript 5.2.2 检查该版本 Vue 的类型声明时会报找不到 `NoInfer`，升级 TypeScript 后再执行类型检查。

## 团队接入前如何验证

上表列出声明的兼容范围。仓库的发布前检查会把构建后的包安装到独立项目，分别验证 Vue 3.5、React 18 和 React 19 的接入、服务端渲染和样式导入。类型检查覆盖 TypeScript 5.4、5.6 和 7.0，搭配 `@types/three` 0.187，分别采用 `bundler` 和 `NodeNext`。

从源码评估时，在仓库根目录执行 `pnpm install --frozen-lockfile`、`pnpm exec playwright install chromium` 和 `pnpm verify:release`。最后一个命令从 Git 暂存区创建独立副本。若有本地改动，请先检查并暂存。实际测试版本、浏览器和结果见 `artifacts/release-check.json`。建议在团队使用的浏览器、显卡和构建工具中复测。

<details id="确认安装" class="details custom-block">
<summary>无法解析包名时，如何确认安装？</summary>

在应用根目录执行以下命令，能输出模板数量就表示 Node.js 可以解析组件入口。

```sh
node -e "import('dtjoy-graph/headless').then(m => console.log(m.workspaceNodeTemplates('zh-CN').length))"
```

</details>
