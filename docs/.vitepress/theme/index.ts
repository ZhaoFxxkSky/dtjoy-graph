import DefaultTheme from 'vitepress/theme'
import { h } from 'vue'
import PageTrail from './PageTrail.vue'
import './style.css'
import './reading.css'

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, { 'doc-before': () => h(PageTrail) }),
}
