import { contours } from './sedimentation'
import { drawingLength, type Path } from './geometry'
import { sample, smooth, N } from './raster'
import { watercolorLayers, type Watercolor } from './watercolor'

// Conservative heat flow on a 0.75 mm sheet grid. Each connection moves
// the same amount out of one cell and into its neighbour.
const step = 0.75,
  width = 281,
  height = 397,
  size = width * height
export function diffusionPaths(fields: Watercolor | undefined, spread: number, count: number) {
  if (!fields || watercolorLayers.some((key) => fields[key]?.length !== N))
    throw Error('Missing watercolor fields.')
  // Compute axial components before interpolation. Angles near 0 and π
  // both describe horizontal flow, including on the seam between samples.
  const horizontal = fields.Direction.map((t) => Math.cos(t * Math.PI) ** 2)
  const diagonal = fields.Direction.map((t) => Math.cos(t * Math.PI - Math.PI / 4) ** 2)
  const source = smooth(
    fields.Pigment.map(
      (p, i) =>
        0.84 * p +
        0.16 * fields.Deposits[i] +
        0.1 * fields['Chromatic variation'][i] +
        0.06 * fields.Boundaries[i],
    ),
    8,
  )
  let concentration = new Float32Array(size),
    next = new Float32Array(size)
  const faces = [
    { delta: 1, axis: horizontal, reverse: false, weight: 1 },
    { delta: width, axis: horizontal, reverse: true, weight: 1 },
    { delta: width + 1, axis: diagonal, reverse: false, weight: 0.5 },
    { delta: width - 1, axis: diagonal, reverse: true, weight: 0.5 },
  ].map((face) => ({ ...face, rate: new Float32Array(size) }))
  for (let i = 0; i < size; i++) {
    const x = (i % width) * step,
      y = Math.floor(i / width) * step
    concentration[i] = sample(source, x, y)
    const edge = sample(fields.Boundaries, x, y)
    const mobility = 0.055 + 0.095 * sample(fields.Diffusion, x, y)
    for (const face of faces) {
      const along = sample(face.axis, x, y)
      face.rate[i] = face.weight * mobility * (1 - 0.92 * edge * (face.reverse ? along : 1 - along))
    }
  }
  // Opposite cells share a conductance. With four cardinal and four
  // half-weight diagonal neighbours the outgoing fraction stays below 1.
  for (const { rate, delta } of faces) {
    for (let i = 0; i < size; i++) {
      const j = i + delta
      rate[i] = j < size && Math.abs((j % width) - (i % width)) <= 1 ? (rate[i] + rate[j]) / 2 : 0
    }
  }
  function advance() {
    next.set(concentration)
    for (const { rate, delta } of faces) {
      for (let i = 0; i < size - delta; i++) {
        const d = rate[i] * (concentration[i + delta] - concentration[i])
        next[i] += d
        next[i + delta] -= d
      }
    }
    ;[next, concentration] = [concentration, next]
  }
  // Record first arrival rather than tracing overlapping snapshots. Even
  // when a front recedes behind a drying boundary it cannot double back.
  const arrival = new Float32Array(size).fill(1)
  const steps = Math.round(12 + spread * 155)
  for (let time = 0; time <= steps; time++) {
    const t = time / steps
    const level = 0.94 - 0.89 * t
    for (let i = 0; i < size; i++) {
      if (arrival[i] === 1 && concentration[i] >= level) {
        const excess = concentration[i] - level
        const shortfall = level + 0.89 / steps - next[i]
        arrival[i] = time === 0 ? 0 : t - excess / (shortfall + excess) / steps
      }
    }
    if (time < steps) advance()
  }
  // Slow steep jumps in arrival time to avoid stacking many fronts
  // on the same ink line. The pass is independent of the clipping mask.
  const limit = step / (count * 0.46)
  for (const sign of [1, -1]) {
    for (let k = 0; k < size; k++) {
      const i = sign === 1 ? k : size - 1 - k
      if (k % width) arrival[i] = Math.min(arrival[i], arrival[i - sign] + limit)
      if (k >= width) arrival[i] = Math.min(arrival[i], arrival[i - sign * width] + limit)
    }
  }
  // Smoothing the arrival times keeps neighbouring tracks ordered.
  for (let pass = 0; pass < 6; pass++) {
    next.set(arrival)
    for (let i = width + 1; i < size - width - 1; i++) {
      if (i % width === 0 || i % width === width - 1) continue
      next[i] =
        (4 * arrival[i] + arrival[i - 1] + arrival[i + 1] + arrival[i - width] + arrival[i + width]) / 8
    }
    arrival.set(next)
  }
  const lines: Path[] = []

  for (let pass = 0; pass < count; pass++) {
    const fronts = contours(arrival, width, (pass + 0.5) / count)
    for (const front of fronts) {
      if (front.length < 24) continue
      const closed = front[0] === front.at(-1)
      const line = front.map((p, j) => {
        const prev = front[j - 1] ?? (closed ? front.at(-2)! : p),
          after = front[j + 1] ?? (closed ? front[1] : p)
        return { x: (step * (prev.x + 2 * p.x + after.x)) / 4, y: (step * (prev.y + 2 * p.y + after.y)) / 4 }
      })
      const { left, right, top, bottom } = fields.bounds
      const inside = (p: Path[number]) => p.x >= left && p.x <= right && p.y >= top && p.y <= bottom
      const cut = line.findIndex((p) => !inside(p))
      if (cut < 0) {
        if (drawingLength([line]) >= (closed ? 40 : 18)) lines.push(line)
        continue
      }
      const points = closed ? [...line.slice(cut), ...line.slice(1, cut)] : line
      let run: Path = []
      for (const point of points) {
        if (inside(point)) run.push(point)
        else if (run.length) {
          if (drawingLength([run]) >= 18) lines.push(run)
          run = []
        }
      }
      if (run.length && drawingLength([run]) >= 18) lines.push(run)
    }
  }
  return lines
}
