<script setup lang="ts">
import { computed, ref } from 'vue'

// Build only on first use. The static tables remain the single source for links and labels.
type Entry = { label: string, href: string, context: string }
const root = ref<HTMLElement>()
const query = ref('')
const entries = ref<Entry[]>([])
function index() {
  if (entries.value.length) return
  const links = root.value?.closest('.vp-doc')?.querySelectorAll<HTMLAnchorElement>('table.dt-fields td a[href]')
  if (!links) return
  for (const link of links) {
    const label = link.textContent?.trim()
    if (!label) continue
    const row = link.closest('tr')!
    const context = Array.from(row.cells, cell => cell.textContent?.trim())
      .filter(text => text && text !== label).join(' · ')
    entries.value.push({ label, context, href: link.href })
  }
}
const matches = computed(() => {
  const search = query.value.trim().toLowerCase()
  if (!search) return []
  const unique = new Map<string, Entry>()
  for (const item of entries.value) {
    if (!unique.has(item.href) && item.label.toLowerCase().includes(search)) unique.set(item.href, item)
  }
  for (const item of entries.value) {
    if (!unique.has(item.href) && item.context.toLowerCase().includes(search)) unique.set(item.href, item)
  }
  return [...unique.values()]
})
</script>

<template>
  <div ref="root" class="dt-lookup" role="search" aria-label="API 索引">
    <div class="finder">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="10" cy="10" r="7" /><path d="m16 16 6 6" />
      </svg>
      <input v-model="query" type="search" aria-label="查找 API" placeholder="查找方法、类型或用途" @input="index" @keydown.esc="query = ''" />
    </div>
    <div v-if="query.trim()" class="matches">
      <div role="status">{{ matches.length ? '找到 ' + matches.length + ' 个入口' : '本页没有匹配项，请使用顶部的文档搜索。' }}</div>
      <a v-for="entry of matches" :key="entry.href" :href="entry.href">
        {{ entry.label }} <span>{{ entry.context }}</span>
      </a>
    </div>
  </div>
</template>

<style scoped>
.dt-lookup { border: 1px solid var(--vp-c-divider); border-radius: 9px; background: var(--vp-c-bg-alt); margin-top: 20px }
.dt-lookup:focus-within { border-color: var(--vp-c-brand-1) }
.finder { display: flex; gap: 10px; align-items: center; padding-inline: 14px; color: var(--vp-c-text-2) }
input { flex: 1; min-width: 0; height: 46px; font-size: 16px; color: var(--vp-c-text-1) }
.matches { padding: 0 16px 8px; max-height: 320px; overflow-y: auto }
.matches div, .matches span { color: var(--vp-c-text-2); font-size: 13px; font-weight: 400 }
.matches a { display: block; border-top: 1px solid var(--vp-c-divider); padding: 10px 0; text-decoration: none; overflow-wrap: anywhere }
.matches a:hover { text-decoration: underline }
.matches a:focus-visible { outline: 2px solid var(--vp-c-brand-1) }
.matches span { display: block }
</style>
