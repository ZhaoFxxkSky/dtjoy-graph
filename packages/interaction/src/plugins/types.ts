import type { GraphChange, GraphInstance, GraphState, GraphUpdate } from '../graph-instance/index.js'

/** A synchronous, instance-local extension. The returned API belongs to this installation. */
export interface GraphPlugin<Api = void> {
  readonly name: string
  install(context: GraphPluginContext): Api
}

export interface GraphCommand {
  /** Unique within one host, for example "orders.inspect". */
  readonly id: string
  readonly label: string | Readonly<Record<'en' | 'zh-CN', string>>
  /** Pure predicate. Rechecked immediately before execution. */
  enabled?(state: GraphState): boolean
  /** Returned promises keep the command busy until settlement. Other return values are ignored. */
  run(state: GraphState): unknown
}

export interface GraphCommandState extends Pick<GraphCommand, 'id' | 'label'> {
  readonly plugin: string
  readonly enabled: boolean
  readonly busy: boolean
}

// Preserve the platform signal type for fetch without requiring DOM or Node
// declarations in a headless TypeScript project.
type PluginSignal = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : {
  readonly aborted: boolean
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void
  removeEventListener(type: 'abort', listener: () => void): void
}

export interface GraphPluginContext extends Pick<GraphInstance, 'getSnapshot'> {
  /** Commit a single API navigation or data replacement after installation. */
  update(patch: GraphUpdate): GraphState
  /** Aborted before cleanup, also when installation fails. */
  readonly signal: PluginSignal
  /** Register during install. The host automatically detaches listeners on removal. */
  onChange(listener: (event: GraphChange) => void): void
  /** Register during install. Cleanup runs in reverse registration order. */
  onDispose(cleanup: () => void): void
  /** Register a toolbar action during install. */
  command(command: GraphCommand): void
  /** Refresh command availability after a plugin-local change. Graph commits refresh automatically. */
  refresh(): void
}

export interface GraphPluginHost {
  readonly instance: GraphInstance
  /** Installing the same descriptor twice returns the existing API. */
  use<Api>(plugin: GraphPlugin<Api>): Api
  get<Api>(plugin: GraphPlugin<Api>): Api | undefined
  remove(plugin: GraphPlugin<unknown>): boolean
  /** Command snapshots in registration order, suitable for custom toolbars. */
  commands(onError?: (cause: unknown) => void): readonly GraphCommandState[]
  /** Async actions resolve on completion. False when absent, disabled, busy or removed in flight. */
  run(id: string): boolean | Promise<boolean>
  /** Called after changes to plugins, commands or the observed graph. */
  subscribe(listener: () => void): () => void
  /** Detach all plugins and subscribers. The graph remains usable. */
  dispose(): void
}
