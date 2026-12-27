import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import { withBase, type Theme } from 'vitepress'
import { name, version } from '../../../package.json'
import { name as core, version as coreVersion } from '../../../packages/core/package.json'
import { name as react, version as reactVersion } from '../../../packages/react/package.json'
import { name as vue, version as vueVersion } from '../../../packages/vue/package.json'
import { name as image, version as imageVersion } from '../../../packages/workspace-image/package.json'
import './style.css'

const packages = [
  { name: core, version: coreVersion, description: '图分析、布局、三维引擎和插件' },
  { name: vue, version: vueVersion, description: 'Vue 3 画布和样式，需同时下载 core' },
  { name: react, version: reactVersion, description: 'React 组件和样式，需同时下载 core' },
  { name: image, version: imageVersion, description: '浏览器导出 SVG 和 PNG，可独立安装' },
]

function download(name: string, version: string, label: string) {
  const archive = name.replace(/^@/, '').replace('/', '-') + '-' + version + '.tgz'
  return h('a', { href: withBase('/downloads/' + archive), download: archive, class: 'dt-download' }, [
    h('svg', { width: 19, height: 19, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': 1.8, 'aria-hidden': 'true' }, [h('path', { d: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4' })]),
    label + ' · v' + version,
  ])
}

export default {
  extends:DefaultTheme,
  enhanceApp({app}){
    app.component('PackageDownload',{
      name:'PackageDownload',
      setup: () => () => download(name, version, '下载组件包'),
    })
    app.component('PackageDownloads', {
      name: 'PackageDownloads',
      setup: () => () => h('div', {
        class: 'dt-packages',
        style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: '12px' },
      }, packages.map(pkg => h('div', {
        key: pkg.name,
        style: { padding: '16px', border: '1px solid var(--vp-c-divider)', borderRadius: '12px',
          display: 'flex', flexDirection: 'column', alignItems: 'flex-start', overflowWrap: 'anywhere' },
      }, [
        h('strong', pkg.name),
        h('span', { style: { flex: 1, marginTop: '4px', fontSize: '14px', color: 'var(--vp-c-text-2)' } }, pkg.description),
        download(pkg.name, pkg.version, '下载 ' + pkg.name.split('/')[1]),
      ]))),
    })
  },
} satisfies Theme
