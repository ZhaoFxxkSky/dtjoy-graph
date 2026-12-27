<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { GraphDiagnostic } from './playground-validation'
import PlayIcon from './PlayIcon.vue'

const props = defineProps<{ issues: GraphDiagnostic[] }>()
defineEmits<{ locate: [issue: GraphDiagnostic] }>()
const size = 5
const start = ref(0)
const list = ref<HTMLDivElement>()
const rows = computed(() => props.issues.slice(start.value, start.value + size))
watch(() => props.issues, () => { start.value = 0 })
watch([start, () => props.issues], () => list.value?.scrollTo(0, 0), { flush: 'post' })
</script>

<template>
  <section class="pg-issues" aria-label="数据问题">
    <div ref="list" class="pg-issue-list">
      <button v-for="(issue, i) in rows" :key="start + i"
        :class="{ advisory: issue.level === 'warning' }"
        :disabled="!issue.path && issue.offset === undefined"
        @click="$emit('locate', issue)">
        <span class="pg-level">{{ issue.level === 'error' ? '错误' : '提示' }}</span>
        <span class="pg-detail">
          <code v-if="issue.path">{{ issue.path }}</code>
          <span>{{ issue.message }}</span>
        </span>
        <PlayIcon v-if="issue.path || issue.offset !== undefined" name="inspect" />
      </button>
    </div>
    <div v-if="issues.length > size" class="pg-issues-nav">
      <span aria-live="polite">{{ start + 1 }}–{{ start + rows.length }} / {{ issues.length }}</span>
      <button :disabled="!start" aria-label="上一页问题" @click="start -= size"><PlayIcon name="prev" /></button>
      <button :disabled="start + size >= issues.length" aria-label="下一页问题" @click="start += size"><PlayIcon name="next" /></button>
    </div>
  </section>
</template>

<style scoped>
.pg-issues { border:1px solid var(--pg-line); border-radius:9px; margin:0 0 14px; overflow:hidden; font-size:13px }
.pg-issue-list { max-height:clamp(104px, 20dvh, 205px); overflow:auto; overscroll-behavior:contain }
.pg-issue-list button {
  width:100%; padding:9px 12px; gap:12px; text-align:left; color:var(--pg-ink);
  --issue-color:var(--vp-c-danger-1); --issue-bg:var(--vp-c-danger-soft);
}
.pg-issue-list button.advisory { --issue-color:var(--vp-c-warning-1); --issue-bg:var(--vp-c-warning-soft) }
.pg-issue-list button:disabled { opacity:1 }
.pg-issue-list button + button,.pg-issues-nav { border-top:1px solid var(--pg-line) }
.pg-issues button:enabled:hover { background:var(--pg-shelf) }
.pg-issues button:focus-visible { outline-offset:-2px }
.pg-level { color:var(--issue-color); background:var(--issue-bg); font-size:12px; padding:2px 7px; border-radius:5px; flex:none; font-weight:600 }
.pg-detail { display:flex; flex-wrap:wrap; gap:2px 12px; min-width:0; flex:1; overflow-wrap:anywhere }
.pg-detail code { font-size:12px; font-weight:550; color:var(--issue-color); white-space:normal }
.pg-issue-list svg { flex:none; color:var(--pg-muted) }
.pg-issues-nav { display:flex; justify-content:flex-end; align-items:center; gap:4px; color:var(--pg-muted); padding:1px 6px }
.pg-issues-nav span { margin-right:6px; font-variant-numeric:tabular-nums }
.pg-issues-nav button { justify-content:center; width:34px; height:32px; border-radius:6px }
@media(max-width:500px) {
  .pg-issue-list button { padding:9px 8px; gap:8px }
  .pg-detail { flex-direction:column }
}
</style>
