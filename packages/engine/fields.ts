import { contours } from './sedimentation'
import { vectorField, type Path, type Point } from './geometry'

// Work in physical coordinates on the completed sheet, before mask clipping.
const width = 211,
  height = 298
type Read = (x: number, y: number) => number

function orbit(read: Read, wash: Read, amount: number, spacing: number) {
  // A single family of concentric rings. The painting supplies every deviation
  // from a circle, including the folds where the radius changes direction.
  const field = new Float32Array(width * height)
  let low = Infinity,
    high = -Infinity
  for (let i = 0; i < field.length; i++) {
    const x = i % width,
      y = Math.floor(i / width)
    const value = Math.hypot(x - 105, y - 148.5) - amount * 48 * wash(x, y)
    field[i] = value
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  const lines: Path[] = []
  for (let level = (Math.floor(low / spacing) + 1) * spacing; level < high; level += spacing) {
    for (const line of contours(field, width, level)) {
      // Preserve closed chains across the arbitrary marching-squares seam.
      const closed = line[0] === line.at(-1)
      const n = line.length - (closed ? 1 : 0)
      if (n < 5) continue
      const points = line.map((p, i) => {
        if (!closed && (i === 0 || i === n - 1)) return p
        const a = line[(i + n - 1) % n],
          b = line[(i + 1) % n]
        return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 }
      })
      const blank = points.findIndex((p) => read(p.x, p.y) < 0.025)
      if (blank < 0) {
        lines.push(points)
        continue
      }
      // A clipped ring may straddle its first vertex. Start in the gap.
      const arc = closed ? [...points.slice(blank, n), ...points.slice(0, blank)] : points
      let run: Path = []
      for (const p of arc) {
        if (read(p.x, p.y) >= 0.025) run.push(p)
        else if (run.length) {
          if (run.length > 1) lines.push(run)
          run = []
        }
      }
      if (run.length > 1) lines.push(run)
    }
  }
  return lines
}

function vortex(read: Read, wash: Read, amount: number, spacing: number, angle: number) {
  const data = new Float32Array(width * height * 2)
  const heading = (angle * Math.PI) / 180
  // Rotate the gradient of the painting by a quarter turn. This follows
  // actual wash boundaries. A small inward pull opens loops into spirals.
  for (let i = 0; i < width * height; i++) {
    const x = i % width,
      y = Math.floor(i / width)
    const gx = (wash(x + 2, y) - wash(x - 2, y)) / 4
    const gy = (wash(x, y + 2) - wash(x, y - 2)) / 4
    const gain = (amount * 65) / (1 + 10 * Math.hypot(gx, gy))
    data[2 * i] = Math.cos(heading) + gain * (0.12 * gx - gy)
    data[2 * i + 1] = Math.sin(heading) + gain * (0.12 * gy + gx)
  }
  const field = vectorField(data, width, height, { width: 210, height: 297, margin: 0 })
  const step = Math.min(0.55, spacing * 0.5)
  const cell = spacing / 4,
    cols = Math.ceil(210 / cell)
  const blocked = new Uint8Array(cols * Math.ceil(297 / cell))
  const key = (x: number, y: number) => Math.floor(y / cell) * cols + Math.floor(x / cell)
  const inside = (x: number, y: number) => x >= 1 && y >= 1 && x <= 209 && y <= 296
  const lines: Path[] = []
  const seeds: Path = []
  // Trace both sides of each accepted curve before filling unvisited gaps.
  let next = 0
  function trace(origin: Point) {
    if (!inside(origin.x, origin.y) || blocked[key(origin.x, origin.y)] || read(origin.x, origin.y) < 0.025)
      return
    // Stop before a spiral runs back over itself. Signed arc lengths let
    // both halves share the same history without blocking adjacent samples.
    const visited = new Map<number, number>([[key(origin.x, origin.y), 0]])
    function half(sign: number) {
      const path: Path = []
      let p = origin
      while (true) {
        const v = field.sample(p.x, p.y)
        const speed = Math.hypot(v.x, v.y)
        if (speed < 0.04) break
        const h = (sign * step) / speed / 2
        const mid = field.sample(p.x + v.x * h, p.y + v.y * h)
        const m = Math.hypot(mid.x, mid.y)
        if (m < 0.04) break
        p = { x: p.x + (sign * step * mid.x) / m, y: p.y + (sign * step * mid.y) / m }
        if (!inside(p.x, p.y) || read(p.x, p.y) < 0.025) break
        const k = key(p.x, p.y)
        if (blocked[k]) break
        const arc = sign * (path.length + 1) * step
        let close = false
        for (let row = -2; row <= 2 && !close; row++)
          for (let col = -2; col <= 2; col++) {
            const earlier = visited.get(k + row * cols + col)
            if (earlier !== undefined && Math.abs(earlier - arc) > spacing * 1.5) {
              close = true
              break
            }
          }
        if (close) break
        if (!visited.has(k)) visited.set(k, arc)
        path.push(p)
      }
      return path
    }
    const line = [...half(-1).reverse(), origin, ...half(1)]
    if ((line.length - 1) * step < Math.max(16, spacing * 7)) return
    lines.push(line)
    for (let i = 0; i < line.length; i++) {
      const p = line[i],
        k = key(p.x, p.y)
      for (let j = -3; j <= 3; j++) {
        const w = Math.floor(Math.sqrt(15 - j * j)),
          start = k + j * cols
        if (start >= 0 && start < blocked.length)
          blocked.fill(
            1,
            start - Math.min(w, start % cols),
            start + Math.min(w, cols - 1 - (start % cols)) + 1,
          )
      }
      if (i > 0 && i % Math.ceil(5 / step) === 0) {
        const q = line[i - 1],
          s = (spacing * 1.08) / step
        for (const sign of [-1, 1])
          seeds.push({ x: p.x - sign * s * (p.y - q.y), y: p.y + sign * s * (p.x - q.x) })
      }
    }
  }
  function drain() {
    while (next < seeds.length) trace(seeds[next++])
  }
  drain()
  for (let y = 2; y < 296; y += spacing)
    for (let x = 2; x < 209; x += spacing) {
      trace({ x, y })
      drain()
    }
  return lines
}

export function fieldDrawing(
  method: 'Orbit' | 'Vortex',
  read: Read,
  wash: Read,
  amount: number,
  spacing: number,
  angle: number,
) {
  return method === 'Orbit' ? orbit(read, wash, amount, spacing) : vortex(read, wash, amount, spacing, angle)
}
