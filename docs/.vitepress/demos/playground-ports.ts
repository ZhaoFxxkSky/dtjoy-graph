import {
  relationId, validWorkspacePorts, type GraphEdit, type NodeSpec, type StrataData, type WorkspacePortSelection,
} from 'dtjoy-graph/headless'

export type PortRow = { name:string; original?:string }
export type PortFields = { inputs:PortRow[]; outputs:PortRow[] }

export function portFields(node: NodeSpec): PortFields {
  const rows = (values:readonly string[] = []) => values.map(name => ({ name, original:name }))
  return { inputs:rows(node.ports?.inputs), outputs:rows(node.ports?.outputs) }
}

/** Resolve names against the pre-edit snapshot. A swap is a single transaction. */
export function portEdits(graph:StrataData, node:NodeSpec, fields:PortFields): GraphEdit[] {
  const names = (rows: PortRow[]) => rows.map(row => row.name.trim())
  const ports = {
    ...(fields.inputs.length && { inputs:names(fields.inputs) }),
    ...(fields.outputs.length && { outputs:names(fields.outputs) }),
  }
  const hasPorts = !!(fields.inputs.length || fields.outputs.length)
  if (hasPorts && !validWorkspacePorts(ports)) throw new Error('每侧可设 1 至 3 个端口。名称须为 1 至 24 个字符，同侧不能重名。')
  function renamed(side:keyof PortFields, explicit?:string) {
    const previous = explicit ?? node.ports?.[side]?.[0]
    if (previous === undefined) return ports[side]?.[0]
    const field = fields[side].find(row => row.original === previous)
    if (!field) throw new Error('端口“' + previous + '”仍有连线，请先改接或删除相关连线。')
    return field.name.trim()
  }
  const edits: GraphEdit[] = [{ type:'updateNode', id:node.id, changes:{ ports:hasPorts ? ports : undefined } }]
  for (const edge of graph.relations) {
    const changes: WorkspacePortSelection = {}
    if (edge.source === node.id) {
      const name = renamed('outputs', edge.sourcePort)
      if (name !== edge.sourcePort) changes.sourcePort = name
    }
    if (edge.target === node.id) {
      const name = renamed('inputs', edge.targetPort)
      if (name !== edge.targetPort) changes.targetPort = name
    }
    if (Object.keys(changes).length) edits.push({ type:'updateRelation', id:relationId(edge), changes })
  }
  return edits
}
