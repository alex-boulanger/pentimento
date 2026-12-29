import type { Composition } from '@pentimento/composition'
import { drawingLength, type Path, type Point } from './geometry'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// Iterative Douglas-Peucker, preserving the original endpoints (including seams).
function simplify(path: Path, tolerance: number) {
  const keep = new Set([0, path.length - 1])
  const stack = [[0, path.length - 1]]
  while (stack.length) {
    const [start, end] = stack.pop()!
    const a = path[start], b = path[end]
    const dx = b.x - a.x, dy = b.y - a.y
    let best = tolerance ** 2, split = -1
    for (let i = start + 1; i < end; i++) {
      const x = path[i].x - a.x, y = path[i].y - a.y
      const t = Math.min(1, Math.max(0, (x*dx + y*dy) / (dx*dx + dy*dy || 1)))
      const error = (x - t*dx)**2 + (y - t*dy)**2
      if (error > best) { best = error; split = i }
    }
    if (split >= 0) {
      keep.add(split)
      stack.push([start, split], [split, end])
    }
  }
  return path.filter((_, i) => keep.has(i))
}

export function travel(paths: Path[]) {
  let total = 0
  for (let i = 1; i < paths.length; i++) total += distance(paths[i-1].at(-1)!, paths[i][0])
  return total
}

// Choose the cheaper direction at each step without drawing across gaps.
export function route(paths: Path[], reorder: boolean) {
  const remaining = paths.slice()
  const result: Path[] = []
  while (remaining.length) {
    const last = result.at(-1)?.at(-1)
    let best = Infinity, next = 0, reverse = false
    if (last) {
      for (let i = 0; i < (reorder ? remaining.length : 1); i++) {
        const path = remaining[i]
        const a = distance(last, path[0]), b = distance(last, path.at(-1)!)
        if (Math.min(a, b) < best) {
          best = Math.min(a, b)
          next = i
          reverse = b < a
        }
      }
    }
    const [path] = remaining.splice(next, 1)
    result.push(reverse ? path.slice().reverse() : path)
  }
  return travel(result) < travel(paths) ? result : paths
}

export function preparePlot(paths: Path[], config: Composition) {
  const g = config.generator
  const minimum = g.type === 'streamlines' ? Math.min(10, g.params.maxLength * config.scale) : 5
  const selected: Path[] = []
  let remaining = config.maxDrawingLength
  for (const raw of paths) {
    if (selected.length >= config.maxStrokes) break
    if (raw.length < 2) continue
    let path = simplify(raw, Math.min(0.04, config.pen.width / 5))
    let ink = drawingLength([path])
    if (ink < minimum) {
      ink = drawingLength([raw])
      if (ink < minimum - 1e-8) continue
      path = raw
    }
    const rounded = path.map(p => ({ x: +p.x.toFixed(3), y: +p.y.toFixed(3) }))
    const length = drawingLength([rounded])
    const cost = Math.max(length, ink)
    if (length < minimum - 0.001 || cost > remaining) continue
    remaining -= cost
    selected.push(path)
  }
  return route(selected, g.type === 'streamlines' || g.type === 'membranes' || g.type === 'sedimentation')
}
