type Item = [string, string]

/** Native controls shared by both selection editors. Labels and option values are always plain text. */
export function editorFields(host: HTMLElement) {
  const doc = host.ownerDocument
  function append<T extends HTMLElement>(label: string, control: T) {
    const row = doc.createElement('label')
    control.setAttribute('aria-label', label)
    row.append(label, control)
    host.append(row)
    return control
  }
  function field(label: string, type: 'text' | 'color' | 'checkbox') {
    const el = doc.createElement('input')
    el.type = type
    return append(label, el)
  }
  function options(el: HTMLSelectElement, items: Item[]) {
    el.replaceChildren()
    for (const [value, caption] of items) {
      const option = doc.createElement('option')
      option.value = value
      option.textContent = caption
      el.append(option)
    }
  }
  function select(label: string, items: Item[]) {
    const el = append(label, doc.createElement('select'))
    options(el, items)
    return el
  }
  return { field, select, options }
}
