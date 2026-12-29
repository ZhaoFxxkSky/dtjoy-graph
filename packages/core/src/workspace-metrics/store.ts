import type { StrataData } from '../types.js'
import { businessStyleText, type WorkspaceBusinessCard } from '../workspace-business.js'
import { field } from '../workspace-fields.js'

/** One transient reading. Sequence numbers are independent across nodes. */
export interface WorkspaceMetric {
  readonly seq: number
  readonly value: string | number
  readonly label?: string
  readonly tone: WorkspaceBusinessCard['tone']
}

/** A complete replacement for one node. Null clears the reading but retains its sequence. */
export interface WorkspaceMetricUpdate {
  readonly id: string
  readonly seq: number
  readonly value: string | number | null
  readonly label?: string
  readonly tone?: WorkspaceMetric['tone']
}

export interface WorkspaceMetricSnapshot {
  readonly revision: number
  /** Ids advanced by this batch, once each in first accepted order. */
  readonly changedIds: readonly string[]
  get(id: string): WorkspaceMetric | undefined
}

export interface WorkspaceMetricStore {
  /** All rows are validated before publication. Older and duplicate sequences are ignored. */
  apply(batch: readonly WorkspaceMetricUpdate[]): WorkspaceMetricSnapshot
  /** Stable and immutable until a newer sequence is accepted. */
  getSnapshot(): WorkspaceMetricSnapshot
  /** Called once per accepted batch. Listener errors are reported together after publication. */
  subscribe(listener: () => void): () => void
}

function sample(row: object, seq: number): WorkspaceMetric | null {
  const raw = field(row,'value')
  const name = field(row,'label')
  const state = field(row,'tone')
  const tone = state === undefined ? 'neutral' : state
  const label = businessStyleText(name,12)
  if (name !== undefined && !label) throw new TypeError('Invalid metric label')
  if (tone !== 'success' && tone !== 'neutral' && tone !== 'warning' && tone !== 'danger') {
    throw new TypeError('Invalid metric tone')
  }
  if (raw === null) return null
  const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : businessStyleText(raw,64)
  if (value === undefined) throw new TypeError('Invalid metric value')
  return Object.freeze({ seq, value, tone, ...(label && {label}) })
}

function snapshot(revision: number, readings: ReadonlyMap<string,WorkspaceMetric>, ids: string[]): WorkspaceMetricSnapshot {
  return Object.freeze({revision, changedIds:Object.freeze(ids), get:(id:string) => readings.get(id)})
}

/** A transport-independent, bounded set of readings for a fixed set of graph node ids. */
export function createWorkspaceMetricStore(data: Pick<StrataData,'nodes'>): WorkspaceMetricStore {
  const sequences = new Map<string,number>()
  for (const {id} of data.nodes) {
    if (typeof id !== 'string' || !id || sequences.has(id)) throw new TypeError('Expected unique node ids')
    sequences.set(id,-1)
  }
  let readings = new Map<string, WorkspaceMetric>()
  let current = snapshot(0,readings,[])
  const listeners = new Set<() => void>()
  let busy = false
  function apply(batch: readonly WorkspaceMetricUpdate[]) {
    if (busy) throw new Error('Cannot publish a nested metric batch')
    if (!Array.isArray(batch)) throw new TypeError('Expected a metric batch')
    busy = true
    try {
      // 同一批每个节点只保留最大序号。清除后仍保留水位，迟到的消息不能恢复旧告警。
      const accepted = new Map<string,{seq:number; metric:WorkspaceMetric|null}>()
      for (let i=0; i<batch.length; i++) {
        const row = field(batch,String(i))
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw new TypeError('Invalid metric row')
        const id = field(row,'id'), seq = field(row,'seq')
        if (typeof id !== 'string' || !sequences.has(id)) throw new RangeError('Unknown metric node')
        if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) throw new TypeError('Invalid metric sequence')
        const metric = sample(row,seq)
        if (seq > (accepted.get(id)?.seq ?? sequences.get(id)!)) accepted.set(id,{seq,metric})
      }
      if (!accepted.size) return current
      readings = new Map(readings)
      for (const [id,{seq,metric}] of accepted) {
        sequences.set(id,seq)
        if (metric) readings.set(id,metric)
        else readings.delete(id)
      }
      current = snapshot(current.revision+1,readings,[...accepted.keys()])
      const errors: unknown[] = []
      for (const listener of [...listeners]) {
        try { listener() } catch (error) { errors.push(error) }
      }
      if (errors.length) throw new AggregateError(errors,'Metric listeners failed after publication')
      return current
    } finally { busy = false }
  }
  function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  return Object.freeze({apply, getSnapshot:() => current, subscribe})
}
