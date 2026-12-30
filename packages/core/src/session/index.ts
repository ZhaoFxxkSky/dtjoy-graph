import { createGraphInstance, type GraphState } from '@dtjoy-graph/interaction'
import { createGraphPluginHost } from '@dtjoy-graph/interaction/plugins'
import { WorkspaceHistoryError } from '@dtjoy-graph/editor'
import { readGraphWorkspace } from '../workspace.js'
import { bindWorkspaceEditor } from '../workspace-editor/index.js'
import { busy, encode, initialReplica, requests, snapshot, type Replica } from '../workspace-replica.js'
import { mergeGraphWorkspaces } from '../workspace-merge.js'
import type { WorkspaceStorage, WorkspaceVersion } from '../workspace-sync.js'
import { exportDraft, readDraft } from './draft.js'
import { requestQueue } from './queue.js'
import { autosave } from './autosave.js'
import type { WorkspaceSession, WorkspaceSessionOptions, WorkspaceSessionState } from './types.js'

export type {
  WorkspaceAutosaveOptions, WorkspaceMergeChoices, WorkspaceSession, WorkspaceSessionOptions, WorkspaceSessionState,
} from './types.js'
export type { WorkspaceSessionDraft } from './draft.js'
export type { WorkspaceStorage, WorkspaceVersion, WorkspaceSaveResult, WorkspaceSyncState } from '../workspace-sync.js'

/** Bind one portable workspace to a graph, an undo stack and versioned storage.
 * The application owns this session and may share it across multiple viewers. */
export function createWorkspaceSession(initial: WorkspaceVersion, storage: WorkspaceStorage,
  options: WorkspaceSessionOptions = {}): WorkspaceSession {
  return attach(initialReplica(initial, storage, options.draft), storage, options)
}

/** Validate a detached draft for the expected document. No storage I/O.
 * Call refresh() to reconcile changes and any unconfirmed write. */
export function restoreWorkspaceSession(key: string, input: unknown, storage: WorkspaceStorage,
  options: Omit<WorkspaceSessionOptions, 'draft'> = {}): WorkspaceSession {
  if ('draft' in options) throw new TypeError('A restored session already contains its draft')
  return attach(readDraft(key, input, storage), storage, options)
}

function attach(state: Replica, storage: WorkspaceStorage, options: WorkspaceSessionOptions): WorkspaceSession {
  const { canEdit, shortcuts = true, showSave = true } = options
  if (canEdit !== undefined && typeof canEdit !== 'function') throw new TypeError('Invalid workspace edit policy')
  const { data, view } = readGraphWorkspace(JSON.parse(state.local))
  const instance = createGraphInstance(data, options.navigation)
  const plugins = createGraphPluginHost(instance)
  const listeners = new Set<() => void>()
  let disposed = false, accepting = false
  let current: WorkspaceSessionState | undefined
  let readLocal!: () => string
  let accept: (local: string, reset: boolean) => void
  let stageRestore!: (local: string, check: () => void) => void
  let refreshCommands!: () => void
  const timer = autosave(options.autosave, () => { void save() })

  const binding = bindWorkspaceEditor(instance, { view, shortcuts, canEdit, historyLimit: options.historyLimit }, {
    get saved() { return state.base.workspace },
    connect(read, replace, apply) { readLocal = read; accept = replace; stageRestore = apply },
    changed(local) {
      if (accepting || disposed) return
      const changed = state.local !== local
      state = { ...state, local }
      timer.update(state, changed)
      notify()
    },
  })
  function permitted(graph: GraphState) {
    if (disposed || (canEdit && canEdit(graph) !== true)) return false
    // A host policy can synchronously close or change the active document.
    return !disposed && graph === instance.getSnapshot()
  }
  const io = requests({
    load: async () => {
      if (disposed) throw new WorkspaceHistoryError('stale')
      return storage.load()
    },
    // Recheck after the saving notification, in case permissions changed.
    save: async (file, version) => permitted(instance.getSnapshot())
      ? storage.save(file, version) : { status: 'denied' },
  }, read, publish)
  const queue = requestQueue(io, getSnapshot)
  const editor = plugins.use({
    name: binding.name,
    install(ctx) {
      const api = binding.install(ctx)
      refreshCommands = ctx.refresh
      ctx.command({
        id: 'workspace.save', label: { en: 'Save', 'zh-CN': '保存' },
        toolbar: showSave, shortcut: shortcuts ? 'Mod+S' : undefined,
        enabled: graph => api.dirty && !state.remote && !busy(state) && permitted(graph),
        run: save,
      })
      ctx.onDispose(() => {
        disposed = true
        timer.cancel()
        try { queue.dispose() } finally {
          notify()
          listeners.clear()
        }
      })
      return api
    },
  })

  function read() {
    // Graph listeners may read the newly published document before the
    // editor's change notification reaches the session.
    const local = readLocal()
    return local === state.local ? state : { ...state, local }
  }

  function getSnapshot(): WorkspaceSessionState {
    if (!current || current.revision !== editor.revision) current = Object.freeze({
      status: disposed ? 'disposed' : state.status, revision: editor.revision,
      version: state.base.version, dirty: editor.dirty, scheduled: timer.scheduled,
      ...(state.remote && { remoteVersion: state.remote.version }),
      ...(state.error && { error: state.error }),
    })
    return current
  }

  function notify() {
    current = undefined
    for (const fn of [...listeners]) {
      try { fn() } catch (error) { console.error('Workspace session listener failed', error) }
    }
  }

  function publish(next: Replica, reset = false) {
    if (disposed) return
    const previous = state, previousSnapshot = current
    const revision = editor.revision
    const replace = reset || previous.local !== next.local
    const acknowledge = previous.base.workspace !== next.base.workspace
    state = next
    current = undefined
    if (replace || acknowledge) {
      accepting = true
      try { accept(next.local, replace) } catch (error) {
        // Observer errors occur after publication. A rejected replacement,
        // on the other hand, must leave the pending conflict intact.
        if (replace && editor.revision === revision) {
          state = previous
          current = previousSnapshot
          throw error
        }
        console.error('Workspace session publication failed', error)
      } finally { accepting = false }
    }
    if (reset) timer.cancel()
    else timer.update(next, false)
    notify()
    if (!disposed && !replace && !acknowledge) {
      try { refreshCommands() } catch (error) { console.error('Workspace command refresh failed', error) }
    }
  }

  function save() {
    if (queue.pending) return queue.pending
    if (!editor.dirty || state.remote) return Promise.resolve(getSnapshot())
    timer.cancel()
    return queue.save()
  }

  function checkStatus(expected: WorkspaceSessionState, blocked: boolean) {
    if (disposed || expected !== getSnapshot()) throw new WorkspaceHistoryError('stale')
    if (blocked || accepting) throw new WorkspaceHistoryError('busy')
  }

  function conflict(expected: WorkspaceSessionState) {
    if (!state.remote) throw new WorkspaceHistoryError('stale')
    checkStatus(expected, busy(state))
    return state.remote
  }

  const session: WorkspaceSession = {
    instance, plugins, editor, getSnapshot, save, dispose: plugins.dispose,
    snapshot: () => snapshot(read()),
    exportDraft: key => exportDraft(key, read()),
    subscribe(listener) {
      if (!disposed) listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh: queue.refresh,
    async flush() {
      // 当前请求结束后最多再等一次通知触发的读取，避免持续更新阻塞页面离开。
      const pending = queue.drain()
      if (pending) {
        await pending
        await queue.drain()
      }
      if (!disposed && state.status === 'ready' && editor.dirty) {
        await save()
        await queue.drain()
      }
      return getSnapshot()
    },
    restore(expected, workspace) {
      const check = () => checkStatus(expected, state.status !== 'ready' || editor.dirty)
      check()
      const local = encode(workspace)
      check()
      stageRestore(local, check)
    },
    previewMerge(expected, choices) {
      const remote = conflict(expected)
      return mergeGraphWorkspaces(JSON.parse(state.base.workspace), JSON.parse(state.local),
        JSON.parse(remote.workspace), choices)
    },
    resolve(expected, choice) {
      const base = conflict(expected)
      const local = choice === 'remote' ? base.workspace : choice === 'local' ? state.local : encode(choice)
      if (choice !== 'remote' && !permitted(instance.getSnapshot())) throw new WorkspaceHistoryError('denied')
      conflict(expected)
      publish({ base, local, status: 'ready' }, true)
    },
  }
  if (options.watch !== undefined) {
    try { queue.watch(options.watch) } catch (error) {
      plugins.dispose()
      throw error
    }
  }
  return Object.freeze(session)
}
