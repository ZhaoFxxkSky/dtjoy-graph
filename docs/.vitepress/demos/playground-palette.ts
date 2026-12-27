import {
  createWorkspaceNodeCatalog, pickText, type NodeSpec, type WorkspaceNodeStyle, type WorkspaceNodeTemplate,
} from 'dtjoy-graph/headless'

export type TemplateDraft = Omit<WorkspaceNodeTemplate, 'attrs'> & { attrs: string }
export const templateFileLimit = 1024 * 1024
const schema = 'dtjoy-graph/templates-v1'

export function formPorts(inputs: readonly string[], outputs: readonly string[]): WorkspaceNodeTemplate['ports'] {
  const filled = (side: readonly string[]) => side.length > 0 && !(side.length === 1 && side[0] === '')
  const ports = {
    ...(filled(inputs) && { inputs: inputs.map(name => name.trim()) }),
    ...(filled(outputs) && { outputs: outputs.map(name => name.trim()) }),
  }
  return ports.inputs || ports.outputs ? ports : undefined
}

// Match parseGraph: the graph, nodes array and node already consume three levels.
export function checkTemplateDepth(value: unknown, depth = 3) {
  if (!value || typeof value !== 'object') return
  if (depth >= 64) throw new Error('图数据嵌套不能超过 64 层，请简化默认属性。')
  for (const item of Object.values(value)) checkTemplateDepth(item, depth + 1)
}

/** Only copy the fields that belong to a template. A node's identity and links stay in the graph. */
export function templateDraft(node?: NodeSpec, style?: WorkspaceNodeStyle): TemplateDraft {
  return {
    label: node ? pickText(node.label, 'zh-CN') || node.id : '',
    type: node?.type ?? '',
    attrs: JSON.stringify(node?.attrs ?? {}, null, 2),
    style: { ...style },
    ...(node?.ports && { ports: formPorts(node.ports.inputs ?? [], node.ports.outputs ?? []) }),
  }
}

export function saveTemplate(
  existing: readonly WorkspaceNodeTemplate[], draft: TemplateDraft, previousType?: string,
): WorkspaceNodeTemplate[] {
  let attrs: WorkspaceNodeTemplate['attrs']
  try {
    attrs = JSON.parse(draft.attrs)
  } catch {
    throw new Error('默认属性需要合法的 JSON 对象，例如 {"owner":"支付团队"}。')
  }
  checkTemplateDepth(attrs)
  const style = Object.fromEntries(Object.entries(draft.style).filter(([, value]) => value !== undefined))
  const candidate = { type: draft.type, label: draft.label, style, attrs, ...(draft.ports && { ports: draft.ports }) }
  const next = [...existing]
  if (previousType === undefined) next.push(candidate)
  else {
    const index = next.findIndex(item => item.type === previousType)
    if (index === -1) throw new Error('找不到要编辑的自定义模板。')
    next[index] = candidate
  }
  return mergeTemplates(next)
}

function checkFileSize(text: string) {
  if (text.length > templateFileLimit || new TextEncoder().encode(text).length > templateFileLimit) {
    throw new Error('模板库不能超过 1 MiB。请精简默认属性或分批管理模板。')
  }
}

function serialize(templates: readonly WorkspaceNodeTemplate[]) {
  const text = JSON.stringify({ schema, templates })
  checkFileSize(text)
  return text
}

/** Validate the entire candidate before replacing any page or browser state. */
function checkedLibrary(next: readonly WorkspaceNodeTemplate[]) {
  const result = next.length ? createWorkspaceNodeCatalog(next, 'zh-CN').slice(-next.length) : []
  for (const item of result) {
    checkTemplateDepth(item.attrs)
    if (new TextEncoder().encode(JSON.stringify(item.attrs)).length > 256 * 1024) {
      throw new Error('默认属性超过图数据的 256 KiB 上限，请缩短内容。')
    }
  }
  return { templates: result, text: serialize(result) }
}

export function mergeTemplates(
  current: readonly WorkspaceNodeTemplate[], incoming: readonly WorkspaceNodeTemplate[] = [],
): WorkspaceNodeTemplate[] {
  return checkedLibrary([...current, ...incoming]).templates
}

export function encodeTemplates(templates: readonly WorkspaceNodeTemplate[]) {
  return checkedLibrary(templates).text
}

export function decodeTemplates(text: string): WorkspaceNodeTemplate[] {
  checkFileSize(text)
  let file
  try { file = JSON.parse(text.replace(/^\uFEFF/, '')) }
  catch { throw new Error('模板库 JSON 无法解析，请检查文件内容。') }
  if (file?.schema !== schema || !Array.isArray(file.templates)) {
    throw new Error('请选择由素材库导出的模板库 JSON 文件。')
  }
  // Unknown fields would otherwise be silently lost on the next save.
  function fields(value: unknown, names: string[]) {
    if (value && typeof value === 'object' && Object.keys(value).some(name => !names.includes(name))) {
      throw new Error('模板库包含不支持的字段，请检查文件版本。')
    }
  }
  fields(file, ['schema', 'templates'])
  for (const item of file.templates) {
    fields(item, ['label', 'type', 'attrs', 'style', 'ports'])
    fields(item?.style, ['color', 'shape', 'icon', 'template', 'statusKey', 'metricKey', 'metricLabel'])
    fields(item?.ports, ['inputs', 'outputs'])
    checkTemplateDepth(item?.attrs)
  }
  return mergeTemplates(file.templates)
}
