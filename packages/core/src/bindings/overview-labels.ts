import type { WorkspaceTokens } from '../workspace-theme.js'
import type { Dot, Size } from './overview-scene.js'

// Reserve small screen-space cells for nodes and accepted labels. Keep the
// bitmap bounded even when a host uses an unusually large CSS canvas.
function occupancy({ width, height }: Size) {
  const step = Math.max(4, width / 1024, height / 1024)
  const stride = Math.ceil(width / step) + 1
  const cells = new Uint8Array(stride * (Math.ceil(height / step) + 1))
  return (x: number, y: number, w: number, h: number, reserve: boolean) => {
    const left = Math.max(0, Math.floor((x - w) / step))
    const right = Math.floor(Math.min(width, x + w) / step)
    const top = Math.max(0, Math.floor((y - h) / step))
    const bottom = Math.floor(Math.min(height, y + h) / step)
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const index = row * stride + col
        if (reserve) cells[index] = 1
        else if (cells[index]) return true
      }
    }
    return false
  }
}

export function drawLabels(ctx: CanvasRenderingContext2D, nodes: Dot[], size: Size, selected: Dot | undefined,
  light: boolean, radius: number, detail: boolean, limit: number, tokens?: WorkspaceTokens) {
  if (!limit || size.width < 24 || size.height < 24 || (!detail && !selected?.visible)) return 0
  ctx.font = '500 12px "Segoe UI", "Microsoft YaHei", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const occupied = occupancy(size)
  if (detail) for (const n of nodes) {
    if (!n.visible) continue
    const r = n === selected ? Math.max(5.5, radius + 2) + 3 : n.neighbor ? radius + 1.3 : radius
    occupied(n.sx, n.sy, r, r, true)
  }
  let count = 0, measured = 0
  const maxMeasurements = Math.max(1200, limit)
  function label(n: Dot) {
    if (!n.visible) return
    measured++
    const active = n === selected
    const text = n.text.length > 24 ? Array.from(n.text.slice(0, 48)).slice(0, 21).join('') + '…' : n.text
    const w = Math.min(156, size.width - 4, ctx.measureText(text).width + 14)
    const cx = Math.max(w / 2 + 2, Math.min(n.sx, size.width - w / 2 - 2))
    const cy = Math.max(12, Math.min(n.sy, size.height - 12))
    const gap = active ? Math.max(5.5, radius + 2) + 8 : radius + 6
    let x = cx, y = cy
    function place(px: number, py: number) {
      if (px < w / 2 + 2 || px > size.width - w / 2 - 2 || py < 12 || py > size.height - 12 ||
        occupied(px, py, w / 2, 10, false)) return false
      x = px
      y = py
      return true
    }
    if (!place(cx, n.sy + gap + 10) && !place(cx, n.sy - gap - 10) &&
      !place(n.sx + gap + w / 2, cy) && !place(n.sx - gap - w / 2, cy)) {
      // A dense cluster must not suppress the selected label.
      if (!active) return
      y = n.sy < size.height / 2 ? Math.min(size.height - 12, n.sy + gap + 10) : Math.max(12, n.sy - gap - 10)
    }
    occupied(x, y, w / 2, 10, true)
    ctx.fillStyle = active ? tokens?.active ?? (light ? '#183e60' : '#bfe9ff')
      : tokens?.card ?? (light ? '#fffffff0' : '#0f2032ed')
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(x - w / 2, y - 10, w, 20, 5)
    else ctx.rect(x - w / 2, y - 10, w, 20)
    ctx.fill()
    ctx.fillStyle = active && !tokens?.active ? (light ? '#fff' : '#122337')
      : tokens?.text ?? (light ? '#253e58' : '#d5e5f3')
    ctx.fillText(text, x, y, w - 10)
    count++
  }
  if (selected) label(selected)
  if (!detail) return count
  if (selected) for (const n of nodes) {
    if (count >= limit || measured >= maxMeasurements) return count
    if (n.neighbor && n !== selected) label(n)
  }
  for (const n of nodes) {
    if (count >= limit || measured >= maxMeasurements) break
    if (n !== selected && !n.neighbor) label(n)
  }
  return count
}
