import type { Context, Params } from './generate'
import { drawingLength, type Path, type Point } from './geometry'

type Zone = { center: Point; angle: number; radius: number; phase: number }

function frame(center: Point, angle: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle)
  return (x: number, y: number) => ({
    x: center.x + x*cos - y*sin, y: center.y + x*sin + y*cos,
  })
}

function place(c: Context, count: number) {
  const zones: Zone[] = []
  const axis = c.axis()
  for (let i = 0; i < count; i++) {
    // Limit the footprint with a tight budget so both screens can still overlap.
    const radius = Math.min(49 * c.scale, 0.78 * Math.sqrt(c.maxDrawingLength / count)) / (1 + 0.32 * i)
    let best = -Infinity
    let choice: Zone | undefined
    for (let j = 0; j < 140; j++) {
      const center = c.anchor()
      const angle = axis + Math.PI * c.random()
      const project = frame(center, angle)
      let score = 0
      for (let x = -4; x <= 4; x++) {
        for (let y = -2; y <= 2; y++) {
          const p = project(x * radius / 5, y * radius / 5)
          score += c.inside(p) ? (c.spatial ? c.activity(p) : c.pigment(p)) : -1
        }
      }
      score /= 45
      for (const zone of zones) {
        const d = Math.hypot(center.x - zone.center.x, center.y - zone.center.y)
        score -= 2 * Math.max(0, 0.95 - d / (radius + zone.radius))
      }
      score += c.variation * c.random() * 0.25
      if (score > best) {
        best = score
        choice = { center, angle, radius, phase: c.random() }
      }
    }
    if (choice && (i === 0 || best > 0)) zones.push(choice)
  }
  return zones
}

// Average across both sides of the stroke so brush texture bends a whole
// family of lines without introducing a sharp kink at every pigment edge.
function wash(c: Context, p: Point, radius: number) {
  const d = Math.min(3, radius / 10)
  return (4 * c.pigment(p) + c.pigment({ x: p.x + d, y: p.y }) +
    c.pigment({ x: p.x - d, y: p.y }) + c.pigment({ x: p.x, y: p.y + d }) +
    c.pigment({ x: p.x, y: p.y - d })) / 8
}

function screens(c: Context, params: Params<'moire'>, zones: Zone[], pitch: number) {
  const paths: Path[] = []
  for (const { center, radius, phase, angle } of zones) {
    for (const layer of [0, 1]) {
      const project = frame(center, angle + layer * params.tilt * Math.PI / 180)
      const spacing = pitch * (1 + layer * params.drift / 100)
      const halfHeight = radius * 0.52
      const offset = (phase - 0.5 + layer * 0.3) * spacing
      const rows = Math.ceil(halfHeight / spacing)
      for (let row = -rows; row <= rows; row++) {
        const y = row * spacing + offset
        const v = y / halfHeight
        if (Math.abs(v) >= 1) continue
        const halfWidth = radius * Math.sqrt(1 - v*v)
        const steps = Math.max(12, Math.ceil(2 * halfWidth / 0.8))
        let path: Path = []
        function flush() {
          if (drawingLength([path]) >= 5) paths.push(path)
          path = []
        }
        for (let j = 0; j <= steps; j++) {
          const x = halfWidth * (2 * j / steps - 1)
          // A shared curved spine follows the wash. Its two sides pull
          // toward the paint with unequal strength to taper the ribbon.
          const u = x / radius
          const spine = project(x, 0)
          const tone = wash(c, spine, radius)
          const bend = Math.tanh((c.distance(project(x, -6)) - c.distance(project(x, 6))) / 9)
          const away = Math.min(1, c.distance(spine) / radius)
          const pull = c.influence * radius * (bend * (away + 0.15 - tone * 0.28))
          const sweep = radius * (0.23 * Math.sin(u * 3.2 + phase * 6.28) + 0.12 * u)
          const baseY = y * (0.68 + 0.22 * Math.cos(u * 3 + phase * 6.28)) + sweep + pull
          const base = project(x, baseY)
          const envelope = 1 - u*u - v*v
          const warp = layer ? params.shift * envelope *
            (0.55 + c.influence * (wash(c, base, radius) * 1.7 - 0.3)) : 0
          const point = layer ? project(x, baseY + warp) : base
          if (!c.inside(point) || c.activity(point) < 0.15) flush()
          else path.push(point)
        }
        flush()
      }
    }
  }
  return paths
}

export function moire(c: Context, params: Params<'moire'>) {
  const zones = place(c, params.zones)
  let pitch = Math.max(0.55, c.pen.width * 2.5, 0.95 / c.density)
  // Re-space both families together. Cutting individual rows destroys the beat.
  for (let attempt = 0; attempt < 12; attempt++) {
    const paths = screens(c, params, zones, pitch)
    const reserve = paths.reduce((sum, p) => sum + p.length * 0.0015, 0)
    const ratio = (drawingLength(paths) + reserve) / c.maxDrawingLength
    if (ratio <= 1 && paths.length <= c.maxStrokes) {
      for (const path of paths) c.emit(path)
      return
    }
    pitch *= Math.max(1.08, ratio, paths.length / c.maxStrokes)
  }
}
