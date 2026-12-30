import { defineConfig } from 'vitepress'
import { nav, sidebar, trails } from './navigation'
import { posix } from 'node:path'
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
export default defineConfig({
  lang:'zh-CN',
  title:'dtjoy-graph',
  description:'多层关系图组件文档，涵盖 Vue、React 和 TypeScript 接入、拓扑编辑、依赖分析与版本同步。',
  base,
  srcExclude:['research/**','roadmap.zh-CN.md','upstream-changelog.md','public/**'],
  head:[['link',{rel:'icon',type:'image/svg+xml',href:base+'graph.svg'}],['meta',{name:'theme-color',content:'#00836c'}]],
  vite:{
    optimizeDeps:{include:[
      'three','d3-force','three/examples/jsm/controls/OrbitControls.js',
      ...['EffectComposer','OutputPass','RenderPass','UnrealBloomPass'].map(name=>'three/examples/jsm/postprocessing/'+name+'.js'),
    ]},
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
        {find:/^dtjoy-graph\/session$/,replacement:built('session/index.js')},
        {find:/^dtjoy-graph\/workspace-image$/,replacement:built('workspace-image.js')},
        {find:/^dtjoy-graph\/vue$/,replacement:built('vue/index.js')},
        {find:/^dtjoy-graph\/vue\/graph$/,replacement:built('vue/graph.js')},
        {find:/^dtjoy-graph\/vue\/workspace$/,replacement:built('vue/workspace.js')},
        {find:/^dtjoy-graph\/vue\/workspace\.css$/,replacement:built('vue/workspace.css')},
      ],
    },
    server:{host:'127.0.0.1',port:5174,strictPort:true},
    preview:{host:'127.0.0.1',port:4174,strictPort:true},
  },
  transformPageData(page) {
    const path = '/' + page.relativePath.replace(/\/index\.md$/, '/').replace(/\.md$/, '')
    const trail = trails.get(path)
    if (trail && trail.home !== path) page.frontmatter.trail = trail
    if (path === '/component-spec.zh-CN' || trails.has(path + '.zh-CN')) {
      page.frontmatter.search = false
    }
  },
  markdown:{
    config(md) {
      // Keep token attributes alongside VitePress's keyboard focus target.
      md.renderer.rules.table_open = (tokens, index, options, _env, renderer) => {
        tokens[index].attrSet('tabindex', '0')
        return renderer.renderToken(tokens, index, options)
      }
      // Label Markdown cells at build time so narrow screens can keep each record together.
      md.core.ruler.after('inline', 'table-fields', state => {
        let headings: string[] = []
        let column = 0
        for (const [index, token] of state.tokens.entries()) {
          if (token.type === 'table_open') {
            token.attrJoin('class', 'dt-fields')
            headings = []
          } else if (token.type === 'th_open') {
            const content = state.tokens[index + 1]
            headings.push(content.children?.map(child => child.content).join('') || content.content)
            token.attrSet('scope', 'col')
          } else if (token.type === 'tr_open') column = 0
          else if (token.type === 'td_open') token.attrSet('data-label', headings[column++] || '')
        }
      })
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
          } else if(relative.startsWith('../') &&
              posix.join(posix.dirname(state.env.relativePath ?? ''), relative).startsWith('../')) {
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
      ...nav,
      page('配置器','playground'),
      page('v'+version,'releases'),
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
    outline:{level:2,label:'本页目录'},
    docFooter:{prev:'上一篇',next:'下一篇'},returnToTopLabel:'回到顶部',sidebarMenuLabel:'文档目录',
    darkModeSwitchLabel:'切换主题',darkModeSwitchTitle:'切换到深色模式',lightModeSwitchTitle:'切换到浅色模式',
    skipToContentLabel:'跳到正文',
    notFound:{title:'页面未找到',quote:'请检查文档地址，或使用搜索查找组件。',linkLabel:'前往文档首页',linkText:'返回首页'},
    footer:{message:'MIT 许可证 · dtjoy-graph',copyright:'使用 VitePress 构建'},
  },
})
