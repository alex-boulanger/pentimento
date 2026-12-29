import { outline } from './outline'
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
    if (count > 1 && (total + reserve > c.maxDrawingLength || forms.length > c.maxStrokes)) continue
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
  const families: Form[][] = []
  const edges = c.regions.slice(0, Math.min(7, count)).map(outline)
  for (let group = 0; group < Math.min(count, c.maxStrokes); group++) {
    const edge = edges[group % edges.length]
    const radius = Math.min(clearance(c, center) * 0.8, Math.max(5, edge.size / 9) * c.scale, 41 * c.scale)
    let origin = center, angle = 0, best = -Infinity
    for (let j = 0; j < 140; j++) {
      const frame = edge.frame(edge.size * c.random())
      const sign = j % 2 ? 1 : -1
      const candidate = frame.normal(sign * radius * (0.25 + 0.75 * c.random()) * c.influence)
      const p = {
        x: Math.max(radius + c.paper.margin + 0.1, Math.min(c.paper.width - radius - c.paper.margin - 0.1, candidate.x)),
        y: Math.max(radius + c.paper.margin + 0.1, Math.min(c.paper.height - radius - c.paper.margin - 0.1, candidate.y)),
      }
      let score = -equilibrium * distance(target, p) / 140 - distance(candidate, p) / radius
      for (const [f] of families) {
        score -= 3 * Math.max(0, 1.15 - overlap - distance(f.center, p) / (radius + f.radius))
      }
      for (let k = 0; k < 16; k++) {
        const q = polar(p, tau * k / 16, radius)
        score += (c.activity(q) - c.influence * c.pigment(q)) / 8
      }
      score += c.random() * c.variation * 0.4
      if (score > best) {
        best = score
        origin = p
        angle = shape === 1 ? Math.atan2(frame.p.y - p.y, frame.p.x - p.x) - tau * 0.34 : frame.angle
      }
    }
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

interface Cell { center: Point; radius: number }

// Intersect each disk with its power diagram cell. A shared chord belongs
// to the lower indexed cell. Both sides use the same deformation field.
function boundary(cell: Cell, cells: Cell[]) {
  let polygon = Array.from({ length: 128 }, (_, i) => polar(cell.center, tau*i/128, cell.radius))
  const power = (p: Point, f: Cell) => distance(p, f.center)**2 - f.radius**2
  for (const other of cells) {
    if (cell === other) continue
    const next: Path = []
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length]
      const x = power(a, cell) - power(a, other), y = power(b, cell) - power(b, other)
      if (x <= 0) next.push(a)
      if ((x <= 0) !== (y <= 0)) {
        const t = x / (x - y)
        next.push({ x: a.x + t*(b.x-a.x), y: a.y + t*(b.y-a.y) })
      }
    })
    polygon = next
  }
  const points: Path = [], hidden: boolean[] = []
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const hide = cells.slice(0, cells.indexOf(cell)).some(other =>
      Math.abs(power(a, cell) - power(a, other)) < 1e-5 &&
      Math.abs(power(b, cell) - power(b, other)) < 1e-5)
    const steps = Math.ceil(distance(a, b))
    for (let j = 0; j < steps; j++) {
      points.push({ x: a.x + j/steps*(b.x-a.x), y: a.y + j/steps*(b.y-a.y) })
      hidden.push(hide)
    }
  })
  return { points, hidden }
}

export function membranes(c: Context, params: Params<'membranes'>) {
  const { count, pressure, elasticity, attraction, repulsion, smoothness } = params
  const cells: Cell[] = []
  const phase = c.random() * tau
  const size = Math.min(28 * c.scale * pressure, c.maxDrawingLength / (5 * count),
    clearance(c, paperCenter(c)) * 0.75)
  for (let i = 0; i < count; i++) {
    let choice: Cell | undefined, best = -Infinity
    const radius = size * (0.8 + c.random() * 0.35)
    for (let j = 0; j < 200; j++) {
      const p = j % 2 && cells.length
        ? polar(c.pick(cells).center, c.random()*tau, radius * (1.1 + c.random()*0.7))
        : polar(c.anchor(), c.random()*tau, radius * c.random())
      if (clearance(c, p) < radius * 1.18) continue
      const spacing = Math.min(...cells.map(f => distance(p, f.center) / (radius + f.radius)))
      if (spacing < 0.53) continue
      const d = c.distance(p)
      let rim = 0
      for (let k = 0; k < 16; k++) {
        const q = polar(p, tau * k / 16, radius)
        rim += (c.activity(q) - repulsion * c.influence * c.pigment(q)) / 16
      }
      const score = 2 * rim + c.activity(p) + c.influence * (attraction * Math.exp(-d / 20) -
        repulsion * c.pigment(p) + 0.5 * Math.min(1, d/radius)) +
        (cells.length ? 1.4 * Math.exp(-Math.abs(spacing - 0.76)*5) : 0) + c.random()*c.variation*0.4
      if (score > best) { choice = { center: p, radius }; best = score }
    }
    if (choice) cells.push(choice)
  }
  function deform(p: Point) {
    const force = (x: number, y: number) => {
      let sum = 0
      for (let i = -2; i <= 2; i++) {
        for (let j = -2; j <= 2; j++) {
          const q = { x: x + i*r/3, y: y + j*r/3 }
          sum += attraction * Math.exp(-c.distance(q)/12) - repulsion * c.pigment(q)
        }
      }
      return sum / 25
    }
    const r = 2 + smoothness * 6
    const amplitude = Math.min(5, size * 0.14) * (1 - 0.5 * elasticity)
    const wave = (v: number) => Math.sin(v / 14 + phase) + c.variation * 0.45 * Math.cos(v / 7 - phase)
    return {
      x: p.x + amplitude * (wave(p.y) + c.influence * (force(p.x+r,p.y) - force(p.x-r,p.y))),
      y: p.y + amplitude * (wave(p.x) + c.influence * (force(p.x,p.y+r) - force(p.x,p.y-r))),
    }
  }
  const boundaries = cells.map(cell => boundary(cell, cells))
  for (let layer = 0; layer < params.repetition; layer++) {
    boundaries.forEach(({ points, hidden }, i) => {
      const { center } = cells[i]
      const t = layer / params.repetition
      const loop = points.map(p => {
        const a = Math.atan2(p.y - center.y, p.x - center.x)
        const shrink = t * (0.45 + 0.2 * Math.sin(2*a + phase + i))
        return deform({ x: p.x + shrink*(center.x-p.x), y: p.y + shrink*(center.y-p.y) })
      })
      const skip = loop.map((p, j) => c.activity(p) < 0.05 ||
        (layer === 0 ? hidden[j] : Math.cos(Math.atan2(p.y-center.y, p.x-center.x) + phase + i) < t - 0.8))
      const start = skip.indexOf(true)
      let path: Path = []
      for (let j = 1; j <= loop.length; j++) {
        const k = (start + j) % loop.length
        if (skip[k]) {
          c.emit(path)
          path = []
        } else {
          if (!path.length) path.push(loop[k])
          path.push(loop[(k+1) % loop.length])
        }
      }
      c.emit(path)
    })
  }
}
