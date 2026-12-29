// Keep the 2D canvas and coordinate worker independent of the multilayer force solver.
export type { WorkspaceBox, WorkspacePosition, StrataData } from './types.js'
export {
  layoutWorkspace, type WorkspaceLayout, type WorkspaceDirection, type WorkspaceLayoutOptions,
  workspaceCoordinates, workspaceLayoutInput, workspacePositions, type WorkspaceLayoutInput,
} from './workspace-layout.js'
export * from './workspace-align.js'
export * from './workspace-overlap.js'
export * from './workspace-container.js'
