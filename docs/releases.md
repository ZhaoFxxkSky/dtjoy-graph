# 更新记录

当前提供本地预览包。请按[安装指南](/guide/installation.md)下载并锁定版本。下表列出近期影响组件接入的变化。

| 版本 | 使用变化 | 相关文档 |
| --- | --- | --- |
| 0.22 | pnpm 工作区拆出核心、Vue、React、图片导出四个独立包，保留原全量包。配置器支持拖放八种节点素材和选择源码导入方式。 | [分包安装与迁移](/guide/packages.md) · [节点素材库](/guide/node-palette.md) |
| 0.21 | Vue 和 React 画布可导出 PNG 和 SVG。Vue 新增小地图和节点定位，配置器支持全屏编辑和逐节点演示。 | [导出图片与演示](/guide/sharing.md) |
| 0.20 | Vue 画布支持连线外观、流动动画和分组框。配置器可编辑成员，导出 Vue 或 React 源码时保留这些设置。 | [连线与分组框](/guide/canvas-design.md) |
| 0.19 | 配置器可以下载和重新打开工作区，也能在当前标签页暂存草稿。工作区 v1 新增可选画布设置，支持逐项合并。 | [工作区文件](/guide/workspaces.md) |
| 0.18 | Vue 局部画布支持节点样式和右键菜单。配置器可以设计节点、编辑关系，导出带有样式的 Vue 或 React 源码。 | [画布配置器](/playground.md) |
| 0.17 | 可以使用强 ETag 提交工作区，检测版本冲突并合并字段。需要宿主接入存储。 | [版本同步](/workspace-sync.zh-CN.md) |
| 0.16 | 局部画布可以显式启用正交连线、吸附与对齐。旧文件未记录 routing 时沿用曲线。 | [局部画布](/components/canvas.md) |
| 0.15 | 新增 Vue 二维组件、后台布局与按修订号更新的批处理。 | [Vue 二维接入](/vue-workspace.zh-CN.md) |
| 0.14 | 可用 Canvas 浏览全图，用 SVG 处理局部编辑。 | [全图总览](/components/overview.md) |

## 许可与来源

dtjoy-graph 基于 kgstrata 独立维护。下载包包含原有 MIT 署名和第三方说明。

[查看许可证](/source/LICENSE.txt) · [第三方说明](/source/THIRD_PARTY_NOTICES.md.txt) · [完整更新记录](/source/CHANGELOG.md.txt)
