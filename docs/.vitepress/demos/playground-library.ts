import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { WorkspaceNodeTemplate } from 'dtjoy-graph/headless'
import { decodeTemplates, encodeTemplates } from './playground-palette.ts'

type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export type TemplateLibrary = ReturnType<typeof createTemplateLibrary>['library']

/** Keep a baseline of the exact bytes we read. Other tabs must not lose their edits. */
export function createTemplateLibrary(access: () => StorageAccess, key: string) {
  const customTemplates = shallowRef<WorkspaceNodeTemplate[]>([])
  const enabled = ref(false), damaged = ref(false), conflict = ref(false), issue = ref('')
  let baseline: string | null = null

  function restore() {
    try { baseline = access().getItem(key) }
    catch { return } // Browsers can deny access even when saving is off.
    if (baseline === null) return
    try {
      customTemplates.value = decodeTemplates(baseline)
      enabled.value = true
    } catch {
      damaged.value = true
      issue.value = '本机模板库无法读取，原副本已保留。请先备份，再清除损坏的副本。'
    }
  }
  function unchanged(storage: StorageAccess) {
    if (conflict.value) return false
    if (storage.getItem(key) === baseline) return true
    conflict.value = true
    issue.value = '本机模板库已在其他页面更改，已暂停保存。请先导出当前页的模板，再刷新读取本机版本。'
    return false
  }
  function save() {
    if (damaged.value || conflict.value) return
    try {
      const storage = access()
      const text = encodeTemplates(customTemplates.value)
      if (!unchanged(storage)) return
      if (text !== baseline) storage.setItem(key, text)
      baseline = text
      enabled.value = true
      issue.value = ''
    } catch {
      issue.value = '本机保存失败。当前页模板已保留，请导出备份并检查存储权限或可用空间。'
    }
  }
  function clear() {
    try {
      const storage = access()
      if (!unchanged(storage)) return
      storage.removeItem(key)
      baseline = null
      damaged.value = enabled.value = false
      issue.value = ''
    } catch {
      issue.value = '无法清除本机副本，请检查浏览器的存储权限。'
    }
  }
  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== key) return
    try { unchanged(access()) } catch { /* Recheck on the next explicit write. */ }
  }
  watch(customTemplates, () => { if (enabled.value) save() }, { flush:'sync' })
  return {
    customTemplates, restore, onStorage,
    library: { enabled, damaged, conflict, issue, save, clear, backup: () => baseline },
  }
}

export function useTemplateLibrary() {
  const path = typeof window === 'undefined' ? '' : window.location.pathname.replace(/\.html$/, '')
  const session = createTemplateLibrary(() => window.localStorage, 'dtjoy-graph:templates:v1:' + path)
  onMounted(() => {
    session.restore()
    window.addEventListener('storage', session.onStorage)
  })
  onBeforeUnmount(() => window.removeEventListener('storage', session.onStorage))
  return session
}
