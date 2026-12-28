import type { Context } from './generate'
import type { Point } from './geometry'

export function fitStrand(
  field: Pick<Context, 'distance' | 'inside'>,
  start: Point,
  end: Point,
  adherence: number,
): [Point, Point] {
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  if (!adherence || length < 1) return [start, end]
  const dx = (end.x - start.x) / length
  const dy = (end.y - start.y) / length

  // The distance grid has 0.5 mm cells. Its half-cell isoline runs between
  // the last painted sample and the first bare sample.
  const painted = (p: Point) => field.distance(p) < 0.25
  function fit(origin: Point, inward: number) {
    const at = (t: number) => ({ x: origin.x + t * dx, y: origin.y + t * dy })
    const initial = painted(origin)
    // Search both ways, limiting shortening so the endpoints cannot swap.
    const reach = Math.min(20, length * 0.45)
    for (let d = 0.25; d <= reach; d += 0.25) {
      for (const sign of [inward, -inward]) {
        const sample = at(sign * d)
        if (!field.inside(sample) || painted(sample) === initial) continue
        let lo = d - 0.25, hi = d
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) / 2
          if (painted(at(sign * mid)) === initial) lo = mid
          else hi = mid
        }
        const target = at(sign * adherence * (lo + hi) / 2)
        if (field.inside(target)) return target
      }
    }
    return origin
  }

  return [fit(start, 1), fit(end, -1)]
}

// Sample at the field resolution but keep only the ends of each straight run.
export function emitStrand(c: Context, [from, to]: [Point, Point], cutoff: number) {
  const dx = to.x - from.x, dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 1) return
  const steps = Math.ceil(length * 2)
  const at = (k: number) => ({ x: from.x + k / steps * dx, y: from.y + k / steps * dy })
  let first = -1
  for (let k = 0; k <= steps + 1; k++) {
    const p = at(k)
    if (k <= steps && c.inside(p) && c.activity(p) >= cutoff) {
      if (first < 0) first = k
    } else if (first >= 0) {
      if ((k - 1 - first) * length / steps >= 1) c.emit([at(first), at(k - 1)])
      first = -1
    }
  }
}

// Penalize the length shared by two fans more than a brief crossing.
// Each new span joins an earlier anchor, so allow one shared endpoint.
export function crowding(a: Point, b: Point, spans: [Point, Point][], width: number) {
  let cost = 0, uses = 0
  const steps = Math.min(128, Math.max(16, Math.ceil(2 * Math.hypot(a.x - b.x, a.y - b.y) / width)))
  for (const [p, q] of spans) {
    if (b === p || b === q) uses++
    const dx = q.x - p.x, dy = q.y - p.y
    const lengthSquared = dx * dx + dy * dy
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps
      const x = a.x + t * (b.x - a.x) - p.x
      const y = a.y + t * (b.y - a.y) - p.y
      const u = Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared))
      const distance = Math.hypot(x - u * dx, y - u * dy)
      cost += 2 * Math.max(0, 1 - distance / width) / steps
    }
  }
  return cost + 0.45 * Math.max(0, uses - 1)
}
