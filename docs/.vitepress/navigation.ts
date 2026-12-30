import type { DefaultTheme } from 'vitepress'

type Group = { text: string, collapsed: boolean, items: { text: string, link: string }[] }
const group = (text: string, links: Record<string, string>, collapsed = true): Group => ({
  text, collapsed, items: Object.entries(links).map(([path, text]) => ({ text, link: '/' + path })),
})

export const guide = [
  group('开始使用', {
    'guide/': '指南概览',
    'guide/installation': '安装',
    'guide/quick-start': '画出第一张图',
    'guide/packages': '分包安装与迁移',
  }, false),
  group('图与数据', {
    'data.zh-CN': '图数据格式',
    'guide/import-json': '导入 JSON',
    'guide/import-checks': '校验与排错',
    'guide/graph-instance': '图实例与状态',
    'guide/graph-expansion': '按需加载子图',
  }, false),
  group('节点与容器', {
    'guide/node-palette': '节点素材库',
    'guide/business-cards': '业务卡片',
    'guide/live-metrics': '实时指标与告警',
    'guide/graph-containers': '嵌套容器',
    'guide/folding': '折叠与展开',
  }),
  group('连线与端口', {
    'guide/connections': '连线规则',
    'guide/ports': '命名端口与改接',
    'guide/edge-editing': '编辑连线路径',
    'guide/canvas-design': '连线动画与分组框',
  }),
  group('布局与交互', {
    'guide/layout': '自动与增量布局',
    'guide/arrange': '对齐与整理',
    'guide/selection': '多选与批量编辑',
    'guide/search': '搜索与定位',
    'guide/filtering': '筛选与隔离',
    'guide/bookmarks': '视图收藏与快照',
  }),
  group('保存与分享', {
    'guide/workspaces': '工作区文件',
    'guide/workspace-session': '保存与版本冲突',
    'guide/workspace-versions': '历史版本与还原',
    'guide/sharing': '导出图片与演示',
  }),
  group('定制与扩展', {
    'guide/node-actions': '自定义节点与操作栏',
    'guide/graph-plugins': '插件与命令',
    'theming-and-i18n.zh-CN': '主题与国际化',
  }),
]

const components = [
  group('画布组件', {
    'guide/choosing': '组件总览',
    'components/graph': 'GraphCanvas · 二维与三维',
    'components/canvas': 'WorkspaceCanvas · 局部编辑',
    'components/overview': 'WorkspaceOverview · 全图',
    'components/strata': 'StrataCanvas · 三维分层',
  }, false),
  group('Vue 接入', { 'vue-workspace.zh-CN': '二维工作区', 'vue.zh-CN': '三维图谱' }, false),
  group('React 接入', { 'workspace.zh-CN': '二维工作区', 'react.zh-CN': '三维图谱' }, false),
  group('原生 TypeScript', { 'getting-started.zh-CN': '挂载三维引擎' }),
]

const reference = [
  group('API 参考', {
    'reference/': 'API 索引',
    'reference/fields': '图数据类型',
    'reference/issues': '校验问题码',
    'headless.zh-CN': '图分析与计算',
  }, false),
  group('画布与渲染', {
    'api.zh-CN': 'Strata 引擎',
    'plugins.zh-CN': '插件接口',
    'workspace-align.zh-CN': '吸附、对齐与分布',
    'workspace-routing.zh-CN': '正交与智能避障',
    'workspace-worker.zh-CN': 'Web Worker 布局',
  }, false),
  group('工作区与同步', {
    'workspace-patch.zh-CN': '增量更新',
    'workspace-sync.zh-CN': '版本同步',
    'workspace-http.zh-CN': 'HTTP 条件保存',
    'workspace-merge.zh-CN': '三方合并',
  }, false),
  group('项目', { 'design.zh-CN': '分层设计', 'releases': '更新记录' }),
]
const examples = [
  group('示例中心', {
    'examples/': '全部示例',
    'examples/analysis': '最短路径与影响分析',
    'examples/sync': '多人编辑与冲突合并',
  }, false),
  group('在线工具', { playground: '画布配置器' }, false),
]

// One catalog drives navigation, reading order and the page trail. Keep legacy URLs.
const sections = { 指南: guide, 组件: components, 'API 参考': reference, 示例: examples }
// VitePress matches directory prefixes in insertion order at equal depth.
export const sidebar: DefaultTheme.SidebarMulti = {
  '/guide/choosing': components, '/guide/': guide, '/data.': guide, '/theming-': guide,
  '/components/': components, '/vue': components, '/react.': components,
  '/workspace.': components, '/getting-started.': components,
  '/examples/': examples, '/': reference,
}
export const nav: DefaultTheme.NavItem[] = []
export const trails = new Map<string, { section: string, home: string, group: string }>()
for (const [section, groups] of Object.entries(sections)) {
  const home = groups[0].items[0].link
  const prefixes = new Set<string>()
  for (const group of groups) {
    for (const { link } of group.items) {
      if (link === '/playground' || link === '/releases') continue
      const path = link.replace(/\.zh-CN$/, '')
      prefixes.add(path.replaceAll('.', '\\.'))
      const trail = { section, home, group: group.text }
      if (trails.has(link)) throw new Error('Duplicate documentation page ' + link)
      trails.set(link, trail)
      if (link !== path) trails.set(path, trail)
    }
  }
  nav.push({ text: section, link: home, activeMatch: '^(?:' + [...prefixes].join('|') + ')(?:[.]|$)' })
}
