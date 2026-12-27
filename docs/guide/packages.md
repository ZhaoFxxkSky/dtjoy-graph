<script setup>
import { version as core } from '../../packages/core/package.json'
import { version as vue } from '../../packages/vue/package.json'
import { version as react } from '../../packages/react/package.json'
import { version as image } from '../../packages/workspace-image/package.json'
</script>

# 分包安装与迁移

只做路径查询，下载 **core** 即可。要在现有页面嵌入二维画布，下载 **core** 和对应的 **Vue 或 React** 包。需要导出图片时，再加 **workspace-image**。

所有包都是本地预览版，尚未发布到 npm。已有应用可以继续使用[全量包 dtjoy-graph](/guide/installation.md)。同一个应用建议选用一套包，避免重复打包引擎或加载两份样式。

在[画布配置器](/playground.md?panel=palette)中点击「导出源码」，选择「分包」，可以直接下载使用这些入口的 Vue 或 React 组件。

维护文档时，在仓库根目录运行 `pnpm docs:dev` 或 `pnpm docs:build`。这两个命令会先构建组件，再启动私有工作区 `@dtjoy-graph/docs` 里的 VitePress。文档站单独管理其依赖，使用组件的应用无需安装它。可运行 `pnpm peers check` 检查整个工作区的依赖兼容性。

## 下载分包

<PackageDownloads />

以下示例使用 pnpm 11。把下载的 `.tgz` 原样放在应用的 `package.json` 旁边。安装包中包含类型声明，无需解压。

## 安装 Vue 或 React 画布

下面以单个现有应用为例。Vue 项目需要 Vue 3.5 或更高版本的 3.x，React 项目需要 React 18 或 19，并保持 `react-dom` 主版本一致。

### 1. 指定本地 core 包

框架包依赖同一版本的 `@dtjoy-graph/core`。打包时 pnpm 会把源码里的 `workspace:*` 替换为实际版本号。为了让 pnpm 从下载文件中解析这条依赖，在应用根目录创建 `pnpm-workspace.yaml`。

```yaml-vue
packages: []
autoInstallPeers: false
overrides:
  '@dtjoy-graph/core': 'file:./dtjoy-graph-core-{{ core }}.tgz'
```

这份配置与仓库的安装验证脚本一致。`autoInstallPeers: false` 让示例显式使用应用已有的框架依赖。已有 pnpm 工作区时，只需合并根目录中的 `overrides`，保留原有的 `packages` 和其他设置。此时覆盖路径相对于工作区根目录，下一步的直接依赖路径相对于应用的 `package.json`。

### 2. 添加应用依赖

选择正在使用的框架，将对应条目合并到 `package.json` 的 `dependencies` 中。应用也会直接从 core 导入数据类型和图分析方法。

::: code-group

```json-vue [Vue]
{
  "dependencies": {
    "@dtjoy-graph/core": "file:./dtjoy-graph-core-{{ core }}.tgz",
    "@dtjoy-graph/vue": "file:./dtjoy-graph-vue-{{ vue }}.tgz"
  }
}
```

```json-vue [React]
{
  "dependencies": {
    "@dtjoy-graph/core": "file:./dtjoy-graph-core-{{ core }}.tgz",
    "@dtjoy-graph/react": "file:./dtjoy-graph-react-{{ react }}.tgz"
  }
}
```

:::

执行安装，再检查图分析入口。输出 `8` 代表可以读取当前版本的八个内置节点模板。

```sh
pnpm install
node -e "import('@dtjoy-graph/core/headless').then(m => console.log(m.workspaceNodeTemplates('zh-CN').length))"
```

若 pnpm 仍尝试从仓库下载 `@dtjoy-graph/core`，检查 `overrides` 所在目录和文件名。首次安装可能需要下载框架和 `d3-force` 等第三方依赖。它们都已在本地 pnpm 缓存中时，可以使用 `pnpm install --offline`。

### 3. 引入组件和样式

将[快速开始](/guide/quick-start.md)中与图谱有关的三行导入换成以下代码，保留原有框架导入、数据和组件写法。二维画布、全图总览和无渲染分析都可以在未安装 Three.js 的项目里使用。

::: code-group

```ts [Vue]
import type { StrataData } from '@dtjoy-graph/core/headless'
import { WorkspaceCanvas } from '@dtjoy-graph/vue/workspace'
import '@dtjoy-graph/vue/workspace.css'
```

```ts [React]
import type { StrataData } from '@dtjoy-graph/core/headless'
import { WorkspaceCanvas } from '@dtjoy-graph/react/workspace'
import '@dtjoy-graph/react/workspace.css'
```

:::

## 单独安装图分析或图片导出

这两个包可以分别安装，无需配置 `overrides`。已有框架画布时，按需执行图片导出命令即可。

::: code-group

```sh-vue [图分析]
pnpm add ./dtjoy-graph-core-{{ core }}.tgz
```

```sh-vue [图片导出]
pnpm add ./dtjoy-graph-workspace-image-{{ image }}.tgz
```

:::

在 Node.js 或浏览器里从 `@dtjoy-graph/core/headless` 导入 `validate`、`shortestPath` 和 `layoutWorkspace`，参阅[路径与影响分析](/examples/analysis.md)。

图片导出包没有运行时依赖。浏览器中将已挂载的 `WorkspaceCanvas` 容器传给它，就能获取图片文件内容和像素尺寸。详见[导出图片与演示](/guide/sharing.md)。

```ts
import { exportWorkspaceImage } from '@dtjoy-graph/workspace-image'

export function exportDiagram(container: HTMLElement) {
  return exportWorkspaceImage(container, { format: 'png', area: 'all', scale: 2 })
}
```

## 迁移已有项目

在同一次变更中移除应用对 `dtjoy-graph` 的依赖、添加新包并更新导入。同步检查动态导入、CSS、Worker 和打包器别名。图数据和保存的工作区文件可沿用原格式，保留文件里的 `dtjoy-graph/workspace-v1` 标识。

| 全量包入口 | 分包入口 |
| --- | --- |
| `dtjoy-graph/headless` | `@dtjoy-graph/core/headless` |
| `dtjoy-graph/workspace-worker` | `@dtjoy-graph/core/workspace-worker` |
| `dtjoy-graph` | `@dtjoy-graph/core` |
| `dtjoy-graph/path` | `@dtjoy-graph/core/path` |
| `dtjoy-graph/audit` | `@dtjoy-graph/core/audit` |
| `dtjoy-graph/diff` | `@dtjoy-graph/core/diff` |
| `dtjoy-graph/internals` | `@dtjoy-graph/core/internals` |
| `dtjoy-graph/vue` | `@dtjoy-graph/vue` |
| `dtjoy-graph/vue/workspace` | `@dtjoy-graph/vue/workspace` |
| `dtjoy-graph/vue/workspace.css` | `@dtjoy-graph/vue/workspace.css` |
| `dtjoy-graph/react` | `@dtjoy-graph/react` |
| `dtjoy-graph/react/workspace` | `@dtjoy-graph/react/workspace` |
| `dtjoy-graph/react/workspace.css` | `@dtjoy-graph/react/workspace.css` |
| `dtjoy-graph/react/styles.css` | `@dtjoy-graph/react/styles.css` |
| `dtjoy-graph/react/path` | `@dtjoy-graph/react/path` |
| `dtjoy-graph/react/audit` | `@dtjoy-graph/react/audit` |
| `dtjoy-graph/react/diff` | `@dtjoy-graph/react/diff` |
| `dtjoy-graph/workspace-image` | `@dtjoy-graph/workspace-image` |

- Vite 项目保留原有 Worker 参数，例如 `import LayoutWorker from '@dtjoy-graph/core/workspace-worker?worker&inline'`。
- 使用三维引擎或 `StrataCanvas` 时安装 `three`，版本范围为 `>=0.154.0 <0.200.0`。TypeScript 项目建议安装对应版本的 `@types/three`。
- 使用三维版本对比插件时，额外安装 `@kgdiff/core`、`@kgdiff/scene` 和 `@kgdiff/compute`，版本范围均为 `^0.12.3`。
- 让团队和 CI 能按同一相对路径取得安装包。升级时一起更新应用依赖、`overrides` 和锁文件。

## 在仓库中开发

组件仓库使用 Node.js 24 和 pnpm 11.25.0。四个分包位于 `packages/core`、`packages/vue`、`packages/react` 和 `packages/workspace-image`。仓库内的 `workspace:*` 会直接链接本地 core，无需添加上面的文件覆盖。

在仓库根目录安装依赖。只修改 Vue 组件时，用带 `...` 的过滤器一起构建它依赖的 core。

```sh
pnpm install --frozen-lockfile
pnpm --filter @dtjoy-graph/vue... build
```

提交前可构建四个包并验证真实安装。检查脚本会把包打成 `.tgz`，在临时项目中安装，验证入口、样式、服务端渲染和 TypeScript 类型。

```sh
pnpm build:packages
pnpm check:packages --offline
```

缓存不全时可运行 `pnpm check:packages`，允许 pnpm 补齐第三方依赖。需要同时构建兼容原导入路径的全量包时，在根目录运行 `pnpm build`。

### 运行分包示例

完成 `pnpm build:packages` 后，可在仓库根目录直接运行以下三个项目。它们都通过 `workspace:*` 使用分包的构建产物。

| 目录 | 启动命令 | 观察结果 |
| --- | --- | --- |
| `examples/vue` | `pnpm -C examples/vue dev` | 首页切换三维退款表，打开 `/live.html` 查看二维订单履约回放 |
| `examples/react` | `pnpm -C examples/react dev` | 用图层面板切换可见层，悬停节点查看提示 |
| `examples/headless` | `pnpm -C examples/headless demo` | 终端输出两版数据之间的依赖证据变化，只用 core |

两个浏览器示例都包含三维画布，因此各自的依赖清单中已有 `three`。将示例复制到仓库外时，按本页的安装步骤把每个 `workspace:*` 改为对应的 `file:` 路径。
