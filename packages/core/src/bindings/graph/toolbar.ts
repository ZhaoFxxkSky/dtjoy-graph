import { attachBookmarks } from './bookmarks.js'
import { graphCommands } from './commands.js'
import { attachGraphFilter } from './filter.js'
import { attachSelectionTools } from './selection.js'
import { attachEdgeTools } from './edge-tools.js'
import type { GraphFrame, GraphViewHandle } from './types.js'

export function graphToolbar(root: HTMLElement, views: GraphViewHandle) {
  const commands = graphCommands(root)
  let filter: ReturnType<typeof attachGraphFilter> | undefined
  let bookmarks: ReturnType<typeof attachBookmarks> | undefined
  let selection: ReturnType<typeof attachSelectionTools> | undefined
  let edges: ReturnType<typeof attachEdgeTools> | undefined
  function sync(frame: GraphFrame) {
    commands.sync(frame)
    const bar = frame.filterable && root.querySelector<HTMLElement>('.dg-filter')
    if (bar) {
      if (!filter) filter = attachGraphFilter(bar, frame)
      else filter.sync(frame)
    } else if (filter) {
      filter.dispose()
      filter = undefined
    }
    const editor = frame.selectionTools && root.querySelector<HTMLElement>('.dg-selection')
    if (selection && selection.host !== editor) {
      selection.dispose()
      selection = undefined
    }
    if (editor) {
      selection ??= attachSelectionTools(editor)
      selection.sync(frame)
    }
    const edgeHost = frame.edgeTools && root.querySelector<HTMLElement>('.dg-edge-tools')
    if (edges && edges.host !== edgeHost) {
      edges.dispose()
      edges = undefined
    }
    if (edgeHost) {
      edges ??= attachEdgeTools(edgeHost)
      edges.sync(frame)
    }
    const host = frame.bookmarks && root.querySelector<HTMLElement>('.dg-bookmarks')
    const key = typeof frame.bookmarks === 'object' ? frame.bookmarks?.storageKey : undefined
    if (bookmarks && (bookmarks.host !== host || bookmarks.key !== key)) {
      bookmarks.dispose()
      bookmarks = undefined
    }
    if (host) {
      bookmarks ??= attachBookmarks(host, key, views)
      bookmarks.sync(frame.locale)
    }
  }
  return { sync, menu: commands.menu, dispose() {
    commands.dispose()
    filter?.dispose()
    selection?.dispose()
    edges?.dispose()
    bookmarks?.dispose()
  } }
}
