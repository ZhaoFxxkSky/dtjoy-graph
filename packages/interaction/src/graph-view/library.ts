import { readGraphView, type GraphViewSnapshot } from './snapshot.js'

interface Bookmark {
  name: string
  view: GraphViewSnapshot
}

export interface BookmarkStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function readBookmarks(value: string): Bookmark[] {
  const data = JSON.parse(value)
  if (data?.version !== 1 || !Array.isArray(data.items)) throw new TypeError('Invalid bookmarks')
  const names = new Set<string>()
  return data.items.map(({ name, view }: Bookmark) => {
    if (typeof name !== 'string' || !name.trim() || name.length > 64 || names.has(name)) {
      throw new TypeError('Invalid bookmark name')
    }
    names.add(name)
    return { name, view: readGraphView(view) }
  })
}

/** On unavailable, malformed or externally modified storage keep the session usable without overwriting it. */
export function bookmarkLibrary(storageKey?: string, storage?: () => BookmarkStore) {
  let items: Bookmark[] = []
  let saved: string | null = null
  let store: BookmarkStore | undefined
  const key = 'dtjoy-graph:views:' + storageKey
  if (storageKey && storage) {
    try {
      store = storage()
      saved = store.getItem(key)
      if (saved !== null) items = readBookmarks(saved)
    } catch { store = undefined }
  }
  function replace(next: Bookmark[]) {
    items = next
    if (!store) return
    try {
      if (saved !== store.getItem(key)) {
        store = undefined
        return
      }
      saved = JSON.stringify({ version: 1, items })
      store.setItem(key, saved)
    } catch { store = undefined }
  }
  return {
    get items(): readonly Bookmark[] { return items },
    get fallback() { return !!storageKey && !store },
    add(name: string, view: GraphViewSnapshot) {
      name = name.trim()
      if (!name || name.length > 64 || items.some(item => item.name === name)) return false
      replace([...items, { name, view: readGraphView(view) }])
      return true
    },
    remove(name: string) {
      replace(items.filter(item => item.name !== name))
    },
  }
}
