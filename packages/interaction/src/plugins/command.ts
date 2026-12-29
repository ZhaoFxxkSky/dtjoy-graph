import type { GraphInstance } from '../graph-instance/index.js'
import type { GraphCommand, GraphCommandTarget } from './types.js'

const kinds = new Set(['node', 'edge', 'canvas'])

export function validTarget(instance: GraphInstance, target: GraphCommandTarget) {
  return target.kind === 'canvas' ||
    ((target.kind === 'node' || target.kind === 'edge') && instance.has(target.kind, target.id))
}

function normalize(value: string) {
  const parts = typeof value === 'string' ? value.toLowerCase().split('+').map(key => key.trim()) : []
  const key = parts.pop()
  const mods = new Set(parts)
  const base = mods.has('mod') ? 'Mod' : mods.has('alt') ? 'Alt' : ''
  const shift = mods.has('shift')
  if (!key || !/^[a-z0-9]$/.test(key) || !base || parts.length !== 1 + Number(shift)) {
    throw new TypeError('Invalid graph shortcut: ' + value)
  }
  const chord = base + (shift ? '+Shift+' : '+') + key.toUpperCase()
  if (chord === 'Mod+K') throw new Error('Mod+K is reserved for the graph command palette')
  return chord
}

/** Copy only public display fields. Keep registration independent of later caller mutations. */
export function presentation(command: GraphCommand, installed: Map<string, GraphCommand>, staged: Map<string, GraphCommand>) {
  const { menu, toolbar, shortcut } = command
  if (toolbar !== undefined && typeof toolbar !== 'boolean') {
    throw new TypeError('Invalid graph command toolbar: ' + command.id)
  }
  if (menu !== undefined && (!Array.isArray(menu) || !menu.length || !menu.every(kind => kinds.has(kind)))) {
    throw new TypeError('Invalid graph command menu: ' + command.id)
  }
  const chord = shortcut === undefined ? undefined : normalize(shortcut)
  if (chord) for (const commands of [installed, staged]) {
    for (const action of commands.values()) {
      if (action.shortcut === chord) throw new Error('Duplicate graph shortcut: ' + chord)
    }
  }
  return {
    ...(menu && { menu: Object.freeze([...new Set(menu)]) }),
    ...(toolbar !== undefined && { toolbar }),
    ...(chord && { shortcut: chord }),
  }
}
