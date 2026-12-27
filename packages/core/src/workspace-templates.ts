import type { NodeSpec } from './types.js'
import type { WorkspaceNodeStyle } from './workspace.js'

/** Editable starting values. Hosts choose a unique id and a layer in the destination graph. */
export interface WorkspaceNodeTemplate {
  ports?: NodeSpec['ports']
  type: string
  label: string
  style: WorkspaceNodeStyle
  attrs: NonNullable<NodeSpec['attrs']>
}

/** Fresh records on every call. The suggested attributes are examples, never live configuration. */
export function workspaceNodeTemplates(locale: 'en' | 'zh-CN' = 'en'): WorkspaceNodeTemplate[] {
  const zh = locale === 'zh-CN'
  return [
    { type:'app', label:zh?'客户端':'Client', style:{icon:'app', color:'#73b8ff', template:'card'}, attrs:{platform:'web'} },
    { type:'gateway', label:zh?'接入网关':'API gateway', style:{icon:'cloud', color:'#57d9c2', template:'detail', shape:'pill'}, attrs:{protocol:'HTTPS'} },
    { type:'service', label:zh?'业务服务':'Service', style:{icon:'service', color:'#57d9c2', template:'detail'}, attrs:{owner:'',version:'1.0'} },
    { type:'queue', label:zh?'消息队列':'Message queue', style:{icon:'cloud', color:'#f6c769', template:'card', shape:'pill'}, attrs:{topic:''} },
    { type:'database', label:zh?'数据库':'Database', style:{icon:'database', color:'#b39bff', template:'detail'}, attrs:{engine:'PostgreSQL'} },
    { type:'cache', label:zh?'缓存':'Cache', style:{icon:'database', color:'#ff987a', template:'compact'}, attrs:{ttlSeconds:300} },
    { type:'team', label:zh?'负责团队':'Team', style:{icon:'people', color:'#ef93be', template:'card'}, attrs:{owner:''} },
    { type:'dashboard', label:zh?'数据看板':'Dashboard', style:{icon:'chart', color:'#73b8ff', template:'card', shape:'rect'}, attrs:{refreshSeconds:60} },
  ]
}
