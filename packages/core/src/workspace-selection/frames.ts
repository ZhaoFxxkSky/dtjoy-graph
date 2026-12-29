import type { WorkspaceFrame } from '../workspace.js'
import { frameDetails, frameId, frameReader } from '../workspace-fields.js'
import type { WorkspaceFrameEdit } from './types.js'

export class WorkspaceFrameError extends TypeError {
  constructor(readonly code: 'conflict' | 'incomplete' | 'missing' | 'duplicate', readonly frameId?: string) {
    super('Workspace frame edit: ' + code)
    this.name = 'WorkspaceFrameError'
  }
}

function availableId(frames: ReadonlyMap<string, WorkspaceFrame>) {
  let i = 1
  while (frames.has('frame-' + i)) i++
  return 'frame-' + i
}

const frameFields: Record<WorkspaceFrameEdit['action'], string[]> = {
  create: ['title', 'color', 'id', 'move'], add: ['id', 'move'], update: ['title', 'color'], remove: [],
}

/** Work on independent rows. A failed transfer cannot detach members from the original frame. */
export function editFrames(input: ReadonlyMap<string, WorkspaceFrame> | undefined, nodes: Set<string>,
  selected: Set<string>, edit: WorkspaceFrameEdit) {
  if (!Object.hasOwn(frameFields, edit.action) ||
      Object.keys(edit).some(key => key !== 'action' && !frameFields[edit.action].includes(key))) {
    throw new TypeError('Invalid frame edit')
  }
  const read = frameReader(id => {
    if (typeof id !== 'string' || !nodes.has(id)) throw new TypeError('Unknown frame member')
    return id
  })
  const frames = new Map<string, WorkspaceFrame>()
  const owners = new Map<string, string>()
  for (const [key, value] of input ?? []) {
    const frame = read(value)
    frames.set(frameId(key), frame)
    for (const id of frame.members) owners.set(id, key)
  }
  const changed = new Set<string>()
  if (edit.action === 'update') {
    const first = selected.values().next().value
    const key = first === undefined ? undefined : owners.get(first)
    const frame = key && frames.get(key)
    if (!frame || frame.members.length !== selected.size || !frame.members.every(id => selected.has(id))) {
      throw new WorkspaceFrameError('incomplete')
    }
    const title = edit.title === undefined ? frame.title : edit.title.trim()
    const color = edit.color === undefined ? frame.color : edit.color
    if (title !== frame.title || color !== frame.color) {
      frames.set(key, { ...frameDetails({ title, color }), members: frame.members })
      for (const id of selected) changed.add(id)
    }
    return { frames, changed, frameId: key }
  }
  let target: string | undefined
  if (edit.action === 'create' || edit.action === 'add') {
    if (edit.move !== undefined && typeof edit.move !== 'boolean') throw new TypeError('Invalid frame transfer')
    if (edit.action === 'create') {
      target = edit.id === undefined ? availableId(frames) : frameId(edit.id)
      if (frames.has(target)) throw new WorkspaceFrameError('duplicate', target)
      const { title, color } = frameDetails(edit)
      frames.set(target, { title: title.trim(), color, members: [...selected] })
    } else {
      target = frameId(edit.id)
      const frame = frames.get(target)
      if (!frame) throw new WorkspaceFrameError('missing', target)
      for (const id of selected) if (owners.get(id) !== target) frame.members.push(id)
    }
  }

  const affected = new Set<string>()
  for (const id of selected) {
    const from = owners.get(id)
    if (from === target) continue
    if (from !== undefined) {
      if (edit.action !== 'remove' && !edit.move) throw new WorkspaceFrameError('conflict', from)
      affected.add(from)
    }
    changed.add(id)
  }
  for (const key of affected) {
    const frame = frames.get(key)!
    frame.members = frame.members.filter(id => !selected.has(id))
    if (!frame.members.length) frames.delete(key)
  }
  return { frames, changed, frameId: target }
}
