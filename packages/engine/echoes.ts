import type { Context } from './generate'
import { drawingLength, type Path, type Point } from './geometry'

// Test the whole segment, including long jumps where a concave contour folds
// around its center. Only reserve space for runs that will actually be plotted.
export function echoWriter(c: Context, reduction: number, spacing: number) {
  let length = 0, strokes = 0
  const gap = reduction * Math.max(c.pen.width * 1.5, Math.min(1.6, spacing * 0.8))
  const cell = reduction ? Math.max(0.1, gap / 3) : 1
  const width = Math.ceil(c.paper.width / cell)
  const height = Math.ceil(c.paper.height / cell)
  const occupied = new Uint8Array(width * height)
  const offsets: number[] = []
  const radius = Math.ceil(gap / cell)
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (Math.hypot(x, y) * cell <= gap) offsets.push(y * width + x)
    }
  }

  function segment(a: Point, b: Point, reserve: boolean) {
    const dx = b.x - a.x, dy = b.y - a.y
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / cell))
    for (let i = 0; i <= steps; i++) {
      const x = Math.floor((a.x + dx * i / steps) / cell)
      const y = Math.floor((a.y + dy * i / steps) / cell)
      const index = y * width + x
      if (reserve) {
        for (const offset of offsets) occupied[index + offset] = 1
      } else if (occupied[index]) return true
    }
    return false
  }

  function plot(path: Path) {
    const ink = drawingLength([path])
    const cost = ink + 0.0015 * path.length
    if (ink < Math.max(5, 4 * gap) || length + cost > c.maxDrawingLength || strokes >= c.maxStrokes) return
    strokes++
    length += cost
    c.emit(path)
    if (!reduction) return
    for (let i = 1; i < path.length; i++) segment(path[i-1], path[i], true)
  }

  return (ring: Path, excluded: boolean[]) => {
    const blocked = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]
      return excluded[i] || !c.inside(a) || !c.inside(b) || (!!reduction && segment(a, b, false))
    })
    const start = blocked.indexOf(true)
    if (start < 0) return plot([...ring, ring[0]])
    // Open the loop at a real gap to avoid an extra pen lift at the seam.
    let run: Path = []
    for (let step = 1; step <= ring.length; step++) {
      const i = (start + step) % ring.length
      if (blocked[i]) {
        plot(run)
        run = []
      } else {
        if (!run.length) run.push(ring[i])
        run.push(ring[(i + 1) % ring.length])
      }
    }
  }
}
