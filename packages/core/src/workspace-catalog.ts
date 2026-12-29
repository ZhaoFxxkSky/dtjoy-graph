import { copyWorkspaceJson } from './workspace.js'
import { nodeStyle } from './workspace-fields.js'
import { validWorkspacePorts } from './workspace-ports.js'
import { workspaceNodeTemplates, type WorkspaceNodeTemplate } from './workspace-templates.js'

/**
 * Build a local catalog with the eight defaults followed by host templates.
 * Each call returns fresh style records and independent, serializable attributes.
 */
export function createWorkspaceNodeCatalog(
  templates: readonly WorkspaceNodeTemplate[] = [], locale: 'en' | 'zh-CN' = 'en',
): WorkspaceNodeTemplate[] {
  const result = workspaceNodeTemplates(locale)
  const used = new Set(result.map(item => item.type))
  const invalid = (en: string, zh: string): never => {
    throw new TypeError(locale === 'zh-CN' ? zh : en)
  }
  // Check data descriptors before reading host values, including nested metadata.
  let items: readonly WorkspaceNodeTemplate[]
  try {
    items = copyWorkspaceJson(templates, false) as readonly WorkspaceNodeTemplate[]
  } catch {
    return invalid('Templates must contain JSON data only.', '素材属性必须是可序列化的 JSON 数据。')
  }
  if (!Array.isArray(items)) invalid('Expected an array of templates.', '请传入节点素材数组。')
  for (const item of items) {
    const { type, label, style, attrs, ports } = item ?? {}
    if (ports !== undefined && !validWorkspacePorts(ports)) {
      invalid('Use one to three distinct port names per side, up to 24 characters each.', '每侧可设 1 至 3 个不重复的端口，名称限 24 个字符。')
    }
    if (typeof type !== 'string' || !type || type.length > 64 || /\s/.test(type)) {
      invalid('Use a type of 1–64 characters without whitespace.', '类型须为 1 至 64 个字符，不能包含空白。')
    }
    if (used.has(type)) invalid('Duplicate template type ' + type, '素材类型“' + type + '”已存在。')
    if (typeof label !== 'string' || !label.trim() || label.trim().length > 80) {
      invalid('Use a name of 1–80 characters.', '名称须为 1 至 80 个字符。')
    }
    if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) {
      invalid('Attributes must be a JSON object.', '默认属性必须是 JSON 对象。')
    }
    try {
      if (!style || typeof style !== 'object' || Array.isArray(style)) throw new TypeError()
      result.push({ type, label: label.trim(), attrs, style: nodeStyle(style), ...(ports && { ports }) })
    } catch {
      invalid('Invalid template style.', '请检查素材的颜色、形状、图标和样式。')
    }
    used.add(type)
  }
  return result
}
