import type { Context, Params } from './generate'
import { drawingLength, type Path, type Point } from './geometry'

const tau = 2 * Math.PI
const polar = (center: Point, angle: number, radius: number) => ({
  x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle),
})
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

interface Form { center: Point; radius: number; path: Path }

// Keep whole strokes. Thin each family evenly before shrinking the last
// remaining outlines, and account for coordinate rounding in the SVG.
function finish(c: Context, families: Form[][]) {
  const repeats = families[0].length
  for (let count = repeats; count >= 1; count--) {
    const forms = families.flatMap(group => Array.from({ length: count }, (_, j) =>
      group[count === 1 ? 0 : Math.round(j * (repeats - 1) / (count - 1))]))
    const total = drawingLength(forms.map(f => f.path))
    const reserve = forms.reduce((sum, f) => sum + (f.path.length - 1) * 0.0015, 0)
    if (count > 1 && total + reserve > c.maxDrawingLength) continue
    const scale = Math.min(1, (c.maxDrawingLength - reserve) / total)
    for (const { center, path } of forms) {
      c.emit(path.map(p => ({
        x: center.x + scale * (p.x - center.x),
        y: center.y + scale * (p.y - center.y),
      })))
    }
    return
  }
}

function paperCenter(c: Context) {
  return { x: c.paper.width / 2, y: c.paper.height / 2 }
}

function clearance(c: Context, p: Point) {
  return Math.min(p.x, p.y, c.paper.width - p.x, c.paper.height - p.y) - c.paper.margin - 0.01
}

function pigmentCenter(c: Context) {
  let weight = 0, sx = 0, sy = 0
  for (let y = 0.5; y < c.paper.height; y++) {
    for (let x = 0.5; x < c.paper.width; x++) {
      const w = c.pigment({ x, y }) ** 2
      weight += w
      sx += x * w
      sy += y * w
    }
  }
  return weight ? { x: sx / weight, y: sy / weight } : paperCenter(c)
}

function chooseCenter(c: Context, forms: Form[], radius: number, target: Point, overlap: number, balance: number) {
  const { width, height, margin } = c.paper
  const pad = margin + radius + 0.1
  let best = paperCenter(c), bestScore = -Infinity
  for (let i = 0; i < 180; i++) {
    const p = { x: pad + c.random() * (width - 2*pad), y: pad + c.random() * (height - 2*pad) }
    let score = -balance * distance(target, p) / 55
    for (const f of forms) {
      const separation = distance(p, f.center) / (radius + f.radius)
      score -= 2.2 * Math.max(0, 1.1 - overlap - separation)
    }
    for (let j = 0; j < 24; j++) {
      const q = polar(p, tau * j / 24, radius)
      score += (2 * c.activity(q) - 2 * c.influence * c.pigment(q)) / 24
    }
    score += c.variation * c.random() * 0.35
    if (score > bestScore) { best = p; bestScore = score }
  }
  return best
}

function primitive(center: Point, radius: number, angle: number, shape: number): Path {
  if (shape === 3) return [polar(center, angle, -radius), polar(center, angle, radius)]
  const sweep = shape === 1 ? tau * 0.68 : tau
  const steps = shape === 2 ? 3 : Math.ceil(sweep * Math.sqrt(radius / 0.24))
  const path = Array.from({ length: steps }, (_, k) => polar(center, angle + k * sweep / steps, radius))
  path.push(shape === 1 ? polar(center, angle + sweep, radius) : path[0])
  return path
}

export function counterweight(c: Context, params: Params<'counterweight'>) {
  const { count, shape, equilibrium, repetition, overlap, displacement } = params
  const center = paperCenter(c)
  const mass = pigmentCenter(c)
  const target = {
    x: center.x + (center.x - mass.x) * equilibrium,
    y: center.y + (center.y - mass.y) * equilibrium,
  }
  const angle = Math.atan2(center.y - mass.y, center.x - mass.x) + c.variation * (c.random() - 0.5)
  const families: Form[][] = []
  for (let group = 0; group < count; group++) {
    const radius = Math.min(clearance(c, center) * 0.88, 42 * c.scale / (1 + group * 0.45))
    const origin = chooseCenter(c, families.map(g => g[0]), radius, target, overlap, equilibrium * c.influence * 1.65)
    const shift = angle + (group % 2 ? Math.PI : 0) + Math.PI / 2
    const travel = Math.min(displacement, radius * 0.65)
    const sign = clearance(c, polar(origin, shift, travel)) > clearance(c, polar(origin, shift, -travel)) ? 1 : -1
    families.push(Array.from({ length: repetition }, (_, j) => {
      const t = j / Math.max(1, repetition - 1)
      const p = polar(origin, shift, sign * travel * t)
      const r = Math.min(clearance(c, p), radius * (1 - 0.48 * t))
      return { center: p, radius: r, path: primitive(p, r, angle, shape) }
    }))
  }
  finish(c, families)
}

export function membranes(c: Context, params: Params<'membranes'>) {
  const { count, pressure, elasticity, attraction, repulsion, smoothness } = params
  const families: Form[][] = []
  const steps = 192
  for (let i = 0; i < count; i++) {
    const radius = Math.min(clearance(c, paperCenter(c)) * 0.8, 39 * c.scale * pressure / Math.sqrt(1 + i * 0.6))
    const center = chooseCenter(c, families.map(g => g[0]), radius, c.anchor(), 0.08, 0.8 * attraction)
    const phase = c.random() * tau, rotation = c.random() * tau
    // Keep vertices on ordered rays so a folded membrane cannot self-intersect.
    const radii = Array.from({ length: steps }, (_, j) => {
      const a = tau * j / steps
      const ripple = 0.23 * Math.cos(2*a + phase) + 0.17 * Math.sin(3*a + rotation) +
        c.variation * 0.17 * Math.sin(5*a + phase)
      const rest = radius * (1 + ripple * (1.4 - elasticity))
      let force = 0
      for (let k = -4; k <= 4; k++) {
        const p = polar(center, a, rest * (1 + k * 0.1))
        const pull = attraction * c.activity(p) * Math.exp(-c.distance(p) / 10)
        force += k * pull / 10 - repulsion * c.pigment(p) / 7
      }
      const dx = Math.cos(a), dy = Math.sin(a)
      const limit = Math.min(
        ((dx > 0 ? c.paper.width - center.x : center.x) - c.paper.margin - 0.01) / Math.abs(dx),
        ((dy > 0 ? c.paper.height - center.y : center.y) - c.paper.margin - 0.01) / Math.abs(dy),
      )
      return Math.min(limit, Math.max(radius * 0.4, rest + radius * c.influence * force))
    })
    let path = radii.map((r, j) => polar(center, tau * j / steps, r))
    // Cyclic averaging relaxes local dents and rounds contacts with the margin.
    for (let pass = 0; pass < 6 + Math.round(80 * smoothness); pass++) {
      path = path.map((p, j) => {
        const a = path[(j + steps - 1) % steps], b = path[(j + 1) % steps]
        return { x: (a.x + 2*p.x + b.x) / 4, y: (a.y + 2*p.y + b.y) / 4 }
      })
    }
    // Drift the inner loops toward a shared eccentric focus. The same
    // boundary then gives tightly compressed and widely spaced folds.
    const focus = polar(center, rotation, radius * 0.28)
    families.push(Array.from({ length: params.repetition }, (_, j) => {
      const t = j / Math.max(1, params.repetition - 1)
      const loop = path.map((p, k) => {
        const a = tau * k / steps
        const contraction = t * (0.54 + 0.12 * Math.sin(3*a + phase + t * 2))
        return { x: p.x + (focus.x - p.x) * contraction, y: p.y + (focus.y - p.y) * contraction }
      })
      loop.push(loop[0])
      return { center, radius, path: loop }
    }))
  }
  finish(c, families)
}
