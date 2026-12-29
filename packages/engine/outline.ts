import type { Path, Point } from './geometry'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// Parameterize by distance so long straight edges receive as much attention
// as the densely sampled curves. Average normals across corners.
export function outline(contour: Path) {
  const lengths = [0]
  contour.forEach((p, i) => lengths.push(lengths[i] + distance(p, contour[(i + 1) % contour.length])))
  const size = lengths.at(-1)!
  function at(offset: number) {
    const s = ((offset % size) + size) % size
    let i = 0
    while (i < contour.length - 1 && lengths[i + 1] <= s) i++
    const a = contour[i], b = contour[(i + 1) % contour.length]
    const t = (s - lengths[i]) / (lengths[i + 1] - lengths[i] || 1)
    return { x: a.x + t*(b.x-a.x), y: a.y + t*(b.y-a.y) }
  }
  function frame(s: number) {
    const span = Math.min(7, size / 8)
    const a = at(s - span), b = at(s + span), p = at(s)
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    return { p, angle, normal: (d: number) => ({
      x: p.x - Math.sin(angle)*d, y: p.y + Math.cos(angle)*d,
    }) }
  }
  return { size, frame }
}
