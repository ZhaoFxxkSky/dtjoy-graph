# 服务影响分析

这是一个独立的 React + TypeScript + Vite 示例。它用虚构零售系统的 10 个节点和 9 条关系，回答“修改支付表会影响哪些应用和服务？”

## 运行

在仓库根目录执行以下命令。示例通过公开包入口加载构建产物，首次启动前需要构建组件。

```sh
pnpm install
pnpm build
pnpm --filter dtjoy-graph-example-impact dev
```

打开 [本地示例](http://127.0.0.1:5262/)。如需单独使用，复制本目录的源码和配置，跳过 `node_modules` 和 `dist`。把 `package.json` 里 `dtjoy-graph` 的 `workspace:*` 换成对应版本号或本地打包文件路径（如 `file:./dtjoy-graph.tgz`），然后在新目录执行 `pnpm install` 和 `pnpm dev`。

## 接入自己的数据

- 在 [src/data.ts](./src/data.ts) 中替换图层、节点和关系。边从使用方指向依赖项，例如“支付服务读取支付表”。
- 在 [src/main.tsx](./src/main.tsx) 中同步调整默认节点、图层权重和关系类型。`traceImpact` 沿入边反查使用方，`impactPath` 给出从变更节点到使用方的一条最短路径。逆序后交给 `path.play`，就能沿实际调用方向回放。
- `NodeSearch` 直接接收数据，选中后更新分析起点。`StrataCanvas` 初始化失败时，`fallback` 显示可点击的关系列表，搜索和分析逻辑保持不变。

## 验证

在本目录运行 `pnpm typecheck` 和 `pnpm build`，再打开页面检查以下操作。

1. 支付表应命中 6 个节点，其中直接依赖 2 个、间接依赖 4 个。点击“移动商城”，应看到“移动商城 → 下单服务 → 支付服务 → 支付表”。
2. 点击“服务层”定位，再点“全图”返回。打开“切换节点”，输入 `orders` 并按 Enter，订单表应命中下单服务和移动商城。再搜索 `mobile`，结果应为空。按 Esc 可取消选择。
3. 在禁用 WebGL 的浏览器中刷新。文本视图应列出 9 条关系，点“应用层”后剩下 3 条。选择影响结果仍可读到完整依赖路径。将窗口收窄到 390 像素，确认页面没有横向滚动。
