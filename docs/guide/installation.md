<script setup>
import { version } from '../../package.json'
</script>

# 安装

当前版本为 {{ version }}，所有安装包均为本地预览版，尚未发布到 npm。

本页介绍全量包 `dtjoy-graph`，适合直接运行[快速开始](/guide/quick-start.md)和配置器按「全量包」导出的源码。只需要图分析、某个框架或图片导出时，参阅[分包安装与迁移](/guide/packages.md)。同一个应用建议选用一套包。

## 下载安装包

<PackageDownload />

保留下载时的文件名，无需解压。已有 Vue 或 React 项目的开发者可以直接跳到[安装依赖](#安装依赖)。

## 准备一个空项目

建议使用 Node.js 24。以下命令通过 Vite 创建 TypeScript 项目，选择一个框架即可。若脚手架提示立即启动开发服务器，可以稍后再启动。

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

## 安装依赖

把下载的 `.tgz` 放在目标应用的 `package.json` 旁边。在这个目录选择项目正在使用的包管理器，执行对应命令。

::: code-group

```sh-vue [npm]
npm install ./dtjoy-graph-{{ version }}.tgz three@0.187.0
```

```sh-vue [pnpm]
pnpm add ./dtjoy-graph-{{ version }}.tgz three@0.187.0
```

:::

二维组件和 `headless` 入口运行时都不加载 Three.js。全量包声明了 `three` 作为同级依赖，因此命令一并安装了示例使用的版本。项目已经安装兼容版本时，可以从命令中去掉 `three@0.187.0`。使用[独立分包](/guide/packages.md)时，只有三维功能需要安装 `three`。

::: tip 在团队和 CI 中使用
包管理器会记录本地文件路径。提交依赖清单和锁文件时，请确保其他开发者及 CI 在安装前也能从相同相对路径读到该文件。创建新项目、下载框架和补齐其他依赖仍可能需要访问包仓库。
:::

## 确认安装

在应用根目录运行下面的命令，检查 Node.js 能否按包名加载公开入口。

```sh
node -e "import('dtjoy-graph/headless').then(m => console.log(m.workspaceNodeTemplates('zh-CN').length))"
```

输出 `8` 表示当前预览版的八个节点模板可以读取。接下来打开[快速开始](/guide/quick-start.md)，把示例复制到应用中。

## 已有项目的版本要求

| 使用场景 | 依赖 |
| --- | --- |
| 全量包 | `three` 版本大于等于 0.154.0 且低于 0.200.0 |
| Vue 组件 | `vue` 3.5 或更高的 3.x 版本 |
| React 组件 | `react` 与 `react-dom` 18 或 19，二者保持相同主版本 |
| 三维 TypeScript 项目 | 建议安装与 `three` 版本一致的 `@types/three` |
| 两版语义对比插件 | 按需安装 `@kgdiff/core`、`@kgdiff/scene`、`@kgdiff/compute`，版本范围均为 `^0.12.3` |

Vue 和 React 依赖可按项目选装。使用 Vue 3.5.44 时建议 TypeScript 5.4.5 或更高版本。组件包自带类型声明，Vite 项目建议使用 `moduleResolution: "bundler"`。样式按组件入口单独引入，具体路径见[选择组件](/guide/choosing.md)。

### 从源码打包

如果你正在修改组件源码，可用 Node.js 24 和 pnpm 11.25.0 在组件仓库根目录执行以下命令，再将生成的 `.tgz` 复制到应用中。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm pack
```

`pnpm build` 会先构建四个分包，再生成兼容原有导入路径的全量包。要单独开发某个框架的组件，参阅[在仓库中开发](/guide/packages.md#在仓库中开发)。
