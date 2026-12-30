# 更新记录

dtjoy-graph 由 [ZhaoFxxkSky](https://github.com/ZhaoFxxkSky/dtjoy-graph) 独立维护。本页按版本列出组件功能和对应示例。

| 版本 | 使用变化 | 相关文档 |
| --- | --- | --- |
| 0.57 | 可按需保留已保存的版本。预览旧图后整图还原，可以撤销，保存时继续检查并发修改。 | [试用历史版本](/guide/workspace-versions.md) |
| 0.56 | 增加 IndexedDB 存储和跨标签页版本检查。页面刷新后可以恢复草稿、待处理的冲突和未收到回执的修改。 | [浏览器本地保存与草稿恢复](/guide/workspace-session.md#在浏览器中保存) |
| 0.55 | 保存时可以继续编辑和撤销。遇到版本冲突时预览合并内容，确认后再写入。Vue 和 React 恢复同一份工作区显示设置。 | [试用保存与合并](/guide/workspace-session.md) |
| 0.54 | Vue 和 React 共用工作区编辑历史。一次撤销同时恢复容器归属与自动排列前的坐标，也能撤回连线改接、样式、分组框和锁定。 | [试用统一撤销](/guide/graph-containers.md) |
| 0.53 | 将成员拖入、移出容器，松手前查看目标。可自动或手动排列直属成员，保留子树内部位置与锁定分支。 | [试用拖拽归组](/guide/graph-containers.md) |
| 0.52 | 新增容器编辑插件。可以嵌套分组、移动成员或解散容器。拖动父节点时，收起的成员也能一起移动。 | [嵌套容器与整体移动](/guide/graph-containers.md) |
| 0.51 | Vue 和 React 画布可用 `incremental` 保留已有节点位置和手动二维视角。开启 `motion` 后，新节点从邻居移入，收起分支时自动取景平滑调整。 | [保留已有位置](/guide/layout.md#保留已有位置) · [展开示例](/guide/graph-expansion.md) |
| 0.50 | Vue 和 React 可共享远程邻居加载。支持并行展开、取消、失败重试和收起分支，保留共用节点与连线。 | [按需加载子图](/guide/graph-expansion.md) |
| 0.49 | 同一插件命令可接入右键菜单、快捷键和可搜索的命令面板。支持 2D 节点、连线、空白处和 3D 节点、空白处。 | [命令入口](/guide/graph-plugins.md#命令入口) |
| 0.48 | Vue 和 React 画布可共享插件命令。内置后退、前进，支持运行时装卸和异步命令防重复执行。 | [插件命令与浏览历史](/guide/graph-plugins.md) |
| 0.47 | 全图总览增加空间索引和标签避让。Vue 与 React 可通过 `lod` 控制远景连线、标签数量和近景切换阈值。 | [分级渲染](/components/overview.md#分级渲染) · [绘制指标](/components/overview.md#绘制指标) |
| 0.46 | 二维和三维共享节点颜色、连线样式和节点点选回调。`focusNode` 支持跨视图定位。`spatial` 可设置三维标签、角标、缩放和弧高。 | [跨视图样式与定位](/components/graph.md#跨视图样式与定位) |
| 0.45 | Vue 和 React 新增 `motion`，统一设置节点与连线增删、自动布局和视图切换动画。移动途中可改变目标，保存时读取最终位置。 | [控制画布动画](/guide/layout.md#控制画布动画) · [布局示例](/guide/layout.md) |
| 0.44 | Vue 和 React 可按类型设置节点内容、连线样式、路径装饰和标签。点击或键盘激活时可以查看详情并保留原选区。 | [节点与连线扩展](/guide/node-actions.md#按类型扩展节点与连线) · [图片导出](/guide/sharing.md) |
| 0.43 | 共享图实例支持批量编辑、撤销和重做。Vue 和 React 新增独立的全图总览入口。自绘画布可复用平移、双指缩放和点选。 | [共享编辑](/guide/graph-instance.md#批量编辑与撤销) · [按需安装](/guide/packages.md#选择展示、交互或编辑) |
| 0.42 | 数据校验、图分析和布局可按需安装。服务端查路径或比较变更影响时，无需安装引擎和布局依赖。 | [分包安装与迁移](/guide/packages.md) |
| 0.41 | 一个图实例可以连接多个 Vue 和 React 画布。同步选区、折叠、筛选和模式，各画布独立缩放。 | [图实例与状态同步](/guide/graph-instance.md) |
| 0.40 | 按节点推送实时读数，显示预警与异常动画。切换 2D 与 3D 时继续更新，旧消息不会覆盖新数据。 | [模拟支付超时](/guide/live-metrics.md) |
| 0.39 | 为节点绘制状态角标，在单选卡片旁放置详情、确认等 HTML 操作，支持键盘访问。 | [试用服务监控节点](/guide/node-actions.md) |
| 0.38 | 拖动控制点绘制路径，改接命名端口，给选区内部或全部可见连线批量改色、改线型和流速。 | [试用连线编辑](/guide/edge-editing.md) |
| 0.37 | 在二维画布中批量调整分组、节点样式和位置锁，预览影响范围，一步撤销。 | [试用批量编辑](/guide/selection.md) |
| 0.36 | 按名称收藏分析视图，跨二维和三维恢复筛选、选区、折叠和镜头。 | [试用视图收藏](/guide/bookmarks.md) |
| 0.35 | 组合图层、节点类型和关系条件，隔离选中节点的上游与下游，在两种视图中查看并恢复原图。 | [试用筛选与隔离](/guide/filtering.md) |
| 0.34 | 按名称或 ID 搜索折叠节点，自动展开所需分支，在 2D 和 3D 中定位目标并高亮调用路径。 | [试用搜索与定位](/guide/search.md) |
| 0.33 | 按父子关系收起子图，保留对外连线。展开时恢复坐标和内层折叠状态，支持 2D 与 3D 同步。 | [试用子图折叠](/guide/folding.md) |
| 0.32 | 新增树形和力导向布局，支持四个方向。接入新节点时可以保留已有坐标。 | [体验增量布局](/guide/layout.md) |
| 0.31 | GraphCanvas 支持在二维编辑和三维浏览之间切换，保留选区、路径和排版。 | [试用视图切换](/components/graph.md) |
| 0.30 | 智能连线绕开卡片，保留指定端口，受阻时可以定位连线、检查节点重叠。 | [模拟端口遮挡](/playground.md?panel=routing) |
| 0.29 | 自动移开重叠卡片，保留已锁定的位置。可对比整理前后、限制移动范围、定位仍重叠的节点并一步撤销。 | [试用重叠整理](/playground.md?panel=overlap) |
| 0.28 | 锁定节点位置后仍可改名、连线和对齐其他卡片。工作区和导出源码保留锁定状态。 | [试用位置锁定](/playground.md?panel=lock) |
| 0.27 | 可指定一个选中节点作为对齐基准。配置器提供六种对齐和两种分布，出现新的卡片重叠时可以取消。 | [批量排列节点](/guide/arrange.md) |
| 0.26 | 校验结果包含原始记录的字段路径。配置器支持一次查看多项问题、点击选中 JSON 值，再应用修复后的图。 | [定位导入问题](/guide/import-checks.md) |
| 0.25 | 业务卡片可绑定状态和指标字段。配置器支持修改字段映射，并可导出 Vue 或 React 组件。 | [业务卡片](/guide/business-cards.md) |
| 0.24 | 节点可定义多个输入和输出端口，改接关系时保留原有 ID 和属性。 | [多端口与改接](/guide/ports.md) |
| 0.23 | Vue、React 和无渲染服务共用连线校验规则，支持检查环路和节点容量。 | [端口与连线规则](/guide/connections.md) |
| 0.22 | pnpm 工作区拆出核心、Vue、React、图片导出四个独立包，保留原全量包。配置器支持拖放八种节点素材和选择源码导入方式。 | [分包安装与迁移](/guide/packages.md) · [节点素材库](/guide/node-palette.md) |
| 0.21 | Vue 和 React 画布可导出 PNG 和 SVG。Vue 新增小地图和节点定位，配置器支持全屏编辑和逐节点演示。 | [导出图片与演示](/guide/sharing.md) |
| 0.20 | Vue 画布支持连线外观、流动动画和分组框。配置器可编辑成员，导出 Vue 或 React 源码时保留这些设置。 | [连线与分组框](/guide/canvas-design.md) |
| 0.19 | 配置器可以下载和重新打开工作区，也能在当前标签页暂存草稿。工作区 v1 新增可选画布设置，支持逐项合并。 | [工作区文件](/guide/workspaces.md) |
| 0.18 | Vue 局部画布支持节点样式和右键菜单。配置器可以设计节点、编辑关系，导出带有样式的 Vue 或 React 源码。 | [画布配置器](/playground.md) |
| 0.17 | 可以使用强 ETag 提交工作区，检测版本冲突并合并字段。需要宿主接入存储。 | [版本同步](/workspace-sync.zh-CN.md) |
| 0.16 | 局部画布可以显式启用正交连线、吸附与对齐。旧文件未记录 routing 时沿用曲线。 | [局部画布](/components/canvas.md) |
| 0.15 | 新增 Vue 二维组件、后台布局与按修订号更新的批处理。 | [Vue 二维接入](/vue-workspace.zh-CN.md) |
| 0.14 | 可用 Canvas 浏览全图，用 SVG 处理局部编辑。 | [全图总览](/components/overview.md) |

## 许可证与更新记录

dtjoy-graph 采用 MIT 许可证。

[查看许可证](/source/LICENSE.txt) · [第三方说明](/source/THIRD_PARTY_NOTICES.md.txt) · [完整更新记录](/source/CHANGELOG.md.txt)
