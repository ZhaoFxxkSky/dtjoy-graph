import { defineConfig } from 'vitepress'
import { fileURLToPath } from 'node:url'
import { version } from '../../package.json'

const prefix = process.env.DOCS_BASE?.trim().replace(/^\/+|\/+$/g,'')
const base = prefix ? '/'+prefix+'/' : '/'
const built = (name: string) => fileURLToPath(new URL('../../dist/'+name, import.meta.url))
const page = (text: string, link: string) => ({ text, link: '/'+link })
// GitHub strips punctuation from these long-standing fragment links. VitePress inserts dashes.
const anchors:Record<string,string> = {
  '大图在-web-worker-里布局':'大图-在-web-worker-里布局',
  '节点nodespec':'节点-nodespec',
  'dtjoy-graphinternals':'dtjoy-graph-internals',
  '两版对比dtjoy-graphdiff':'两版对比-dtjoy-graph-diff',
  'version-comparison-dtjoy-graphdiff':'version-comparison-dtjoy-graph-diff',
  '映射审计dtjoy-graphaudit':'映射审计-dtjoy-graph-audit',
  'mapping-audit-dtjoy-graphaudit':'mapping-audit-dtjoy-graph-audit',
  'auditpaneldtjoy-graphreactaudit':'auditpanel-dtjoy-graph-react-audit',
  'auditpanel-dtjoy-graphreactaudit':'auditpanel-dtjoy-graph-react-audit',
  '例子接管模式':'例子-接管模式',
}
const sidebar = [
  {text:'开始使用',items:[
    page('快速开始','guide/quick-start'),page('安装','guide/installation'),page('分包安装与迁移','guide/packages'),
    page('选择组件','guide/choosing'),page('画布配置器','playground'),
    page('定位导入问题','guide/import-checks'),page('批量排列节点','guide/arrange'),
    page('节点素材库','guide/node-palette'),page('业务卡片','guide/business-cards'),
    page('端口与连线规则','guide/connections'),page('多端口与改接','guide/ports'),
    page('连线与分组框','guide/canvas-design'),page('导出图片与演示','guide/sharing'),
    page('工作区文件','guide/workspaces'),page('图数据格式','data.zh-CN'),
  ]},
  {text:'可视化组件',items:[
    page('局部画布 · WorkspaceCanvas','components/canvas'),
    page('全图总览 · WorkspaceOverview','components/overview'),
    page('三维分层 · StrataCanvas','components/strata'),
  ]},
  {text:'示例与实践',items:[
    page('示例中心','examples/'),page('最短路径与影响分析','examples/analysis'),page('多人编辑与冲突合并','examples/sync'),
  ]},
  {text:'框架接入',collapsed:false,items:[
    page('Vue 二维工作区','vue-workspace.zh-CN'),page('React 二维工作区','workspace.zh-CN'),
    page('Vue 三维图谱','vue.zh-CN'),page('React 三维图谱','react.zh-CN'),
    page('原生 TypeScript','getting-started.zh-CN'),
  ]},
  {text:'工作区进阶',collapsed:true,items:[
    page('正交连线与避障','workspace-routing.zh-CN'),page('对齐、吸附与分布','workspace-align.zh-CN'),
    page('后台布局','workspace-worker.zh-CN'),page('增量更新','workspace-patch.zh-CN'),
    page('版本同步','workspace-sync.zh-CN'),page('HTTP 条件保存','workspace-http.zh-CN'),page('三方合并','workspace-merge.zh-CN'),
  ]},
  {text:'API 参考',collapsed:false,items:[
    page('模块与导入路径','reference/'),page('Strata 引擎','api.zh-CN'),
    page('Headless 图分析','headless.zh-CN'),page('插件开发','plugins.zh-CN'),
    page('主题与国际化','theming-and-i18n.zh-CN'),page('分层设计','design.zh-CN'),
    page('更新记录','releases'),
  ]},
]

export default defineConfig({
  lang:'zh-CN',
  title:'dtjoy-graph',
  description:'多层关系图组件文档，涵盖 Vue、React 和 TypeScript 接入、拓扑编辑、依赖分析与版本同步。',
  base,
  srcExclude:['research/**','roadmap.zh-CN.md','upstream-changelog.md','public/**'],
  head:[['link',{rel:'icon',type:'image/svg+xml',href:base+'graph.svg'}],['meta',{name:'theme-color',content:'#00836c'}]],
  vite:{
    optimizeDeps:{include:['three','d3-force']},
    plugins:[{
      name:'dev-docs-icon',
      configureServer(server){
        server.middlewares.use((req,res,next)=>{
          if(req.url==='/favicon.ico') {
            res.writeHead(302,{Location:base+'graph.svg'}).end()
          } else next()
        })
      },
    }],
    resolve:{
      dedupe:['vue'],
      alias:[
        {find:/^dtjoy-graph$/,replacement:built('index.js')},
        {find:/^dtjoy-graph\/headless$/,replacement:built('headless.js')},
        {find:/^dtjoy-graph\/workspace-image$/,replacement:built('workspace-image.js')},
        {find:/^dtjoy-graph\/vue$/,replacement:built('vue/index.js')},
        {find:/^dtjoy-graph\/vue\/workspace$/,replacement:built('vue/workspace.js')},
        {find:/^dtjoy-graph\/vue\/workspace\.css$/,replacement:built('vue/workspace.css')},
      ],
    },
    server:{host:'127.0.0.1',port:5174,strictPort:true},
    preview:{host:'127.0.0.1',port:4174,strictPort:true},
  },
  markdown:{
    config(md) {
      // Existing guides also render on Git hosts. Resolve their repository paths only for the site.
      md.core.ruler.after('inline','local-examples',state=>{
        for(const block of state.tokens) for(const token of block.children ?? []) {
          if(token.type==='code_inline' && token.content.includes('{{')) token.attrSet('v-pre','')
          if(token.type!=='link_open') continue
          const href=token.attrGet('href') ?? ''
          const [relative,fragment]=href.split('#')
          if(fragment) {
            const key=decodeURIComponent(fragment)
            if(Object.hasOwn(anchors,key)) token.attrSet('href',relative+'#'+anchors[key])
          }
          let target=''
          if(href.startsWith('http://localhost:5207/')) {
            const url=new URL(href)
            target='previews/'+(url.pathname.slice(1)||'index.html')+url.search
          } else if(relative==='../examples/workspace' || relative==='../examples/workspace/README.md') {
            target='previews/index.html?view=components'
          } else if(relative==='../examples/plugin') {
            target='source/highlight-type.ts.txt'
          } else if(relative.startsWith('../')) {
            target='source/'+relative.split('/').pop()+'.txt'
          }
          if(target) {
            token.attrSet('href',base+target)
            token.attrSet('target','_blank')
            token.attrSet('rel','noopener')
          }
        }
      })
    },
  },
  themeConfig:{
    logo:'/graph.svg',
    socialLinks:[{ icon:'github', link:'https://github.com/ZhaoFxxkSky/dtjoy-graph' }],
    nav:[
      {...page('指南','guide/quick-start'),activeMatch:'^/guide/'},
      {...page('组件','components/canvas'),activeMatch:'^/components/'},
      page('配置器','playground'),
      {...page('示例','examples/'),activeMatch:'^/examples/'},
      {...page('API 参考','reference/'),activeMatch:'^/(reference/|api\\.|headless\\.)'},
      {text:'v'+version,items:[page('下载组件包','guide/installation'),page('更新记录','releases')]},
    ],
    sidebar,
    search:{provider:'local',options:{
      translations:{
        button:{buttonText:'搜索文档',buttonAriaLabel:'搜索文档'},
        modal:{displayDetails:'显示详情',resetButtonTitle:'清除搜索',backButtonTitle:'返回',noResultsText:'没有找到相关内容',
          footer:{selectText:'选择',navigateText:'切换',closeText:'关闭'}},
      },
      miniSearch:{
        options:{
          tokenize:(text:string)=>text.match(/[a-zA-Z0-9_$]+|[\u3400-\u9fff]/g) ?? [],
        },
        searchOptions:{combineWith:'AND',fuzzy:false,prefix:true},
      },
    }},
    outline:{level:[2,3],label:'本页目录'},
    docFooter:{prev:'上一篇',next:'下一篇'},returnToTopLabel:'回到顶部',sidebarMenuLabel:'文档目录',
    darkModeSwitchLabel:'切换主题',darkModeSwitchTitle:'切换到深色模式',lightModeSwitchTitle:'切换到浅色模式',
    skipToContentLabel:'跳到正文',
    notFound:{title:'页面未找到',quote:'请检查文档地址，或使用搜索查找组件。',linkLabel:'前往文档首页',linkText:'返回首页'},
    footer:{message:'MIT 许可证 · dtjoy-graph',copyright:'使用 VitePress 构建'},
  },
})
