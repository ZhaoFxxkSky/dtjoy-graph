/** Handles keyboard dismissal, outside clicks and focus for toolbar panels. */
export function toolbarPopover(host: HTMLElement, trigger: HTMLButtonElement, panel: HTMLElement) {
  const doc = host.ownerDocument
  panel.setAttribute('role', 'group')
  panel.tabIndex = -1

  function outside(e: Event) {
    if (!host.contains(e.target as Node)) dismiss()
  }
  function focusOut(e: FocusEvent) {
    if (e.relatedTarget && !host.contains(e.relatedTarget as Node)) dismiss()
  }
  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || panel.hidden || e.isComposing) return
    e.stopPropagation()
    e.preventDefault()
    dismiss()
    trigger.focus({ preventScroll: true })
  }
  function dismiss() {
    panel.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    doc.removeEventListener('pointerdown', outside, true)
  }
  function show(input: HTMLInputElement) {
    const height = host.closest<HTMLElement>('.dg-graph')!.clientHeight
    panel.style.setProperty('--dg-panel-height', height + 'px')
    panel.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    doc.addEventListener('pointerdown', outside, true)
    const touch = doc.defaultView?.matchMedia?.('(pointer: coarse)').matches
    const target = touch ? panel : input
    target.focus({ preventScroll: true })
  }
  host.addEventListener('focusout', focusOut)
  host.addEventListener('keydown', escape)
  dismiss()
  return { show, dismiss, dispose() {
    dismiss()
    host.removeEventListener('focusout', focusOut)
    host.removeEventListener('keydown', escape)
    host.replaceChildren()
  } }
}
