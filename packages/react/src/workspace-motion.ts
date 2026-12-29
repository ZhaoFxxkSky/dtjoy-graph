import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  attachWorkspaceMotion, watchWorkspaceMotion, workspaceFlow,
  type StrataData, type WorkspaceMotion, type WorkspaceMotionFrame,
} from '@dtjoy-graph/core/workspace'
import type { Positions } from './workspace-geometry.js'

const useCommit = typeof document === 'undefined' ? useEffect : useLayoutEffect

export function useWorkspaceMotion(svg: RefObject<SVGSVGElement | null>, config: WorkspaceMotion | undefined,
  target: Positions, editing: boolean, preview: boolean, collapsed?: readonly string[], incremental?: StrataData) {
  const [allowed, setAllowed] = useState(false)
  const [frame, paint] = useState<WorkspaceMotionFrame>()
  const timeline = useRef<ReturnType<typeof attachWorkspaceMotion> | null>(null)
  const disabled = config === false
  const enabled = !!config && allowed && !preview
  const context = JSON.stringify(collapsed) ?? ''
  const flowEnabled = workspaceFlow(config)

  useCommit(() => watchWorkspaceMotion(svg.current!, disabled, setAllowed), [svg, disabled])
  useCommit(() => {
    if (!enabled) { paint(undefined); return }
    const driver = attachWorkspaceMotion(svg.current!, paint)
    timeline.current = driver
    return () => { driver.dispose(); timeline.current = null }
  }, [svg, enabled])
  useCommit(() => {
    timeline.current?.update(target, typeof config === 'object' ? config : {}, context, editing, incremental)
  }, [target, config, context, editing, enabled, incremental])

  const active = enabled && frame?.target === target ? frame : undefined
  return {
    points: active?.points ?? target, fit: active?.fit,
    flowEnabled, particles: allowed && flowEnabled,
  }
}
