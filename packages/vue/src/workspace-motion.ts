import { computed, shallowRef, watchPostEffect, type Ref } from 'vue'
import {
  attachWorkspaceMotion, watchWorkspaceMotion, workspaceFlow,
  type StrataData, type WorkspaceMotion, type WorkspaceMotionFrame, type WorkspacePosition,
} from '@dtjoy-graph/core/workspace'

type Positions = Map<string, WorkspacePosition>

export function useWorkspaceMotion(svg: Ref<SVGSVGElement | null>, config: () => WorkspaceMotion | undefined,
  target: () => Positions, editing: () => boolean, preview: () => boolean, collapsed: () => readonly string[] | undefined,
  incremental: () => StrataData | undefined) {
  const allowed = shallowRef(false)
  const frame = shallowRef<WorkspaceMotionFrame>()
  const timeline = shallowRef<ReturnType<typeof attachWorkspaceMotion>>()
  const disabled = computed(() => config() === false)
  const enabled = computed(() => !!config() && allowed.value && !preview())
  const flowEnabled = computed(() => workspaceFlow(config()))

  watchPostEffect(cleanup => {
    if (svg.value) cleanup(watchWorkspaceMotion(svg.value, disabled.value, value => { allowed.value = value }))
  })
  watchPostEffect(cleanup => {
    if (!svg.value || !enabled.value) {
      timeline.value = undefined
      frame.value = undefined
      return
    }
    const driver = attachWorkspaceMotion(svg.value, next => { frame.value = next })
    timeline.value = driver
    cleanup(driver.dispose)
  })
  watchPostEffect(() => {
    const options = config()
    timeline.value?.update(target(), typeof options === 'object' ? options : {}, JSON.stringify(collapsed()) ?? '', editing(), incremental())
  })

  const active = computed(() => enabled.value && frame.value?.target === target() ? frame.value : undefined)
  return {
    displayed: computed(() => active.value?.points ?? target()),
    fit: computed(() => active.value?.fit),
    flowEnabled, particles: computed(() => allowed.value && flowEnabled.value),
  }
}
