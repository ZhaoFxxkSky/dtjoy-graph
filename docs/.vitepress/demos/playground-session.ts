import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { withBase } from 'vitepress'
import { encodeDocument, decodeDocument, type WorkspaceDocument } from './playground-file'
import type { PlayOptions } from './playground-code'
import type { Frame } from './playground-state'

export function useWorkspaceSession(
  props: { frame: Frame; initial: () => PlayOptions },
  restore: (doc: WorkspaceDocument, name: string) => void,
) {
  const key = 'dtjoy-graph:draft:v1:' + withBase('/playground.html')
  const enabled = ref(false)
  const damaged = ref(false)
  const clearFailed = ref(false)
  const issue = ref('')
  const time = ref('')
  const baseline = shallowRef({ text: '', name: '', status: '未修改' })
  const snapshot = shallowRef({ text: '', error: '' })
  const dirty = computed(() => !!snapshot.value.error || snapshot.value.text !== baseline.value.text ||
    props.frame.name !== baseline.value.name)
  const status = computed(() => dirty.value ? '已修改' : baseline.value.status)
  const mark = (text: string, name: string, status: string) => { baseline.value = { text, name, status } }
  const stamp = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit' })

  function capture() {
    try {
      snapshot.value = { text: encodeDocument(props.frame), error: '' }
    } catch (err) {
      snapshot.value = { text: '', error: err instanceof Error ? err.message : '无法保存当前工作区。' }
    }
  }
  function saveDraft() {
    try {
      if (snapshot.value.error) {
        issue.value = '暂停暂存。' + snapshot.value.error
        return
      }
      const savedAt = Date.now()
      sessionStorage.setItem(key, JSON.stringify({ name:props.frame.name, text:snapshot.value.text, savedAt }))
      enabled.value = true
      time.value = stamp(savedAt)
      issue.value = ''
    } catch {
      issue.value = '暂存失败，请检查浏览器存储权限或空间。请下载工作区保留修改。'
    }
  }
  function clearDraft() {
    try {
      sessionStorage.removeItem(key)
      enabled.value = damaged.value = clearFailed.value = false
      time.value = issue.value = ''
    } catch {
      clearFailed.value = true
      issue.value = '清除失败，请检查浏览器的存储权限后重试。'
    }
  }
  function recover() {
    let raw
    try {
      raw = sessionStorage.getItem(key)
    } catch {
      // Storage may be blocked. Only surface this if the user tries to enable drafts.
      return
    }
    if (raw === null) return
    try {
      const { text, name, savedAt } = JSON.parse(raw)
      if (typeof name !== 'string' || !name.trim() || name.length > 72 ||
        !Number.isSafeInteger(savedAt) || savedAt < 0 || savedAt > 8640000000000000) throw new Error()
      const doc = decodeDocument(text,props.initial()).document
      mark(encodeDocument(doc),name,'已恢复草稿')
      enabled.value = true
      time.value = stamp(savedAt)
      restore(doc,name)
    } catch {
      damaged.value = true
      issue.value = '本标签页的草稿无法读取，已暂停暂存。清除损坏的草稿后可重新开启。'
    }
  }

  let ready = false
  let mounted = true
  onBeforeUnmount(() => { mounted = false })
  onMounted(async () => {
    await nextTick() // Wait for the parent to resolve viewport direction and the site theme.
    if (!mounted) return
    capture()
    mark(snapshot.value.text,props.frame.name,'未修改')
    ready = true
    recover()
  })
  watch(() => props.frame, (now, prev) => {
    // Immutable frames let focus and selection changes skip serialization and storage entirely.
    if (!ready || (now.data === prev.data && now.options === prev.options && now.points === prev.points &&
      now.styles === prev.styles && now.frames === prev.frames && now.edgeStyles === prev.edgeStyles &&
      now.lockedIds === prev.lockedIds && now.name === prev.name)) return
    const previous = snapshot.value.text
    capture()
    if (enabled.value && !clearFailed.value &&
      (snapshot.value.error || snapshot.value.text !== previous || now.name !== prev.name)) saveDraft()
  })
  return { snapshot, enabled, time, issue, damaged, clearFailed, dirty, status, mark, saveDraft, clearDraft }
}
