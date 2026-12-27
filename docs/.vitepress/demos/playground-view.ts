import { nextTick, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** View-only controls stay out of the workspace and its undo history. */
export function useEditorView(root:Ref<HTMLElement | undefined>) {
  const expanded = ref(false)
  const minimap = ref(false)
  const native = ref(false)
  let previous:HTMLElement | SVGElement | undefined
  let savedScroll = 0
  let unmounted = false

  function sync() {
    const active = document.fullscreenElement === root.value
    if (active && !expanded.value) {
      void document.exitFullscreen().catch(() => {})
      return
    }
    if (!active && native.value) leave()
    native.value = active
  }

  function leave() {
    if (!expanded.value) return
    expanded.value = native.value = false
    if (document.fullscreenElement === root.value) void document.exitFullscreen().catch(() => {})
    if (unmounted) return
    nextTick(() => {
      previous?.focus({preventScroll:true})
      window.scrollTo({top:savedScroll,behavior:'instant'})
    })
  }

  function toggle() {
    const el = root.value
    if (!el) return
    if (expanded.value) return leave()
    const current = document.activeElement
    previous = current instanceof HTMLElement || current instanceof SVGElement ? current : undefined
    savedScroll = window.scrollY
    expanded.value = true
    // Embedded previews can deny native fullscreen. The editor also fills the page in that case.
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      try { void el.requestFullscreen().then(sync).catch(() => {}) } catch { /* Page mode remains available. */ }
    }
    nextTick(() => {
      el.scrollTop = 0
      el.querySelector<HTMLElement>('.pg-expand')?.focus({preventScroll:true})
    })
  }
  function keydown(event:KeyboardEvent) {
    const el = root.value
    if (!expanded.value || !el || event.isComposing || event.defaultPrevented || el.querySelector('dialog[open]')) return
    if (event.key === 'Escape') {
      event.preventDefault()
      leave()
    }
    if (event.key !== 'Tab' || native.value) return
    const targets = [...el.querySelectorAll<HTMLElement>('button:enabled, a[href], input:enabled, select:enabled, [tabindex="0"]')]
      .filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden')
    const first = targets[0], last = targets.at(-1)
    if (!first || !last) return
    if (!el.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus()
    }
  }
  onMounted(() => {
    minimap.value = new URLSearchParams(location.search).get('map') === '1'
    document.addEventListener('fullscreenchange',sync)
    window.addEventListener('keydown',keydown)
  })
  onBeforeUnmount(() => {
    unmounted = true
    document.removeEventListener('fullscreenchange',sync)
    window.removeEventListener('keydown',keydown)
    leave()
  })
  return { minimap, expanded, native, toggle }
}
