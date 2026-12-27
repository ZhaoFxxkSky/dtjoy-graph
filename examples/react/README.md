# React graph with a layer panel

[简体中文](#图层面板和节点提示)

Use Node 24 and pnpm 11.25.0. Build `@dtjoy-graph/react` and its local `@dtjoy-graph/core` dependency from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm --filter "@dtjoy-graph/react..." build
pnpm -C examples/react dev
```

Open the URL printed by Vite. Toggle the Tables layer, hover over a table and double-click it to reveal its fields. The [React entry](src/main.tsx) mounts `LayerList` and `NodeTip` inside `StrataCanvas` and imports `@dtjoy-graph/react/styles.css`. The [graph data](src/data.ts) uses the `StrataData` type from `@dtjoy-graph/core/headless`.

For a standalone copy, see [installing the two archives](../README.md#use-one-outside-this-repository). This 3D example includes Three.js.

## 图层面板和节点提示

在仓库根目录运行上面的命令，打开 Vite 输出的地址。用左侧面板隐藏再显示 Tables 层，悬停查看节点提示，双击表节点展开字段。

[入口代码](src/main.tsx)从 `@dtjoy-graph/react` 加载三维画布和面板，同时引入 `@dtjoy-graph/react/styles.css`。[示例数据](src/data.ts)从 `@dtjoy-graph/core/headless` 导入图类型。复制到仓库外时，按照[独立安装说明](../README.md#在仓库外运行)配置 React 和 core 的本地安装包，保留已有的 Three.js 依赖。
