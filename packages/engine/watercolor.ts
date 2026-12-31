import { oklab } from './colour'
import { clamp, smooth, W, H, N } from './raster'
import { reserveAxes, type Reserve } from './reserve'

export const watercolorLayers = [
  'Pigment',
  'Diffusion',
  'Boundaries',
  'Deposits',
  'Direction',
  'Chromatic variation',
] as const
export type WatercolorLayer = (typeof watercolorLayers)[number]
export type Watercolor = Record<WatercolorLayer, Float32Array> & {
  bounds: { left: number; right: number; top: number; bottom: number }
}
const unit = (v: number) => clamp(v, 0, 1)
const plane = () => new Float32Array(N)

// A straight transition from unpainted paper to a full-width wash is
// usually a taped border. Require a clear, abrupt step across most of
// the sheet so an isolated bloom on white keeps its actual perimeter.
function washBounds(active: Uint8Array) {
  const cols = new Uint16Array(W),
    rows = new Uint16Array(H)
  for (let i = 0; i < N; i++)
    if (active[i]) {
      cols[i % W]++
      rows[Math.floor(i / W)]++
    }
  function margin(counts: Uint16Array, across: number, reverse: boolean) {
    const value = (i: number) => counts[reverse ? counts.length - 1 - i : i] / across
    for (let i = 0; i < counts.length * 0.18; i++) {
      if (value(i) < 0.02) continue
      if (i < 3 || value(i + 2) < 0.65) return 0
      return i + 2
    }
    return 0
  }
  return {
    x0: margin(cols, H, false),
    x1: W - 1 - margin(cols, H, true),
    y0: margin(rows, W, false),
    y1: H - 1 - margin(rows, W, true),
  }
}

// Estimate one response curve for the entire sheet. The expanded selections
// change statistics only, so no rectangle can appear in the sampled signal.
function calibration(active: Uint8Array, areas: Reserve[]) {
  const regions = areas.map((area) => ({ ...area, project: reserveAxes(area.angle).project }))
  const sheet: number[] = [],
    local: number[] = []
  for (let i = 0; i < N; i += 7) {
    if (!active[i]) continue
    sheet.push(i)
    const x = (((i % W) + 0.5) * 210) / W,
      y = ((Math.floor(i / W) + 0.5) * 297) / H
    if (
      regions.some((r) => {
        const { u, v } = r.project(x - r.x, y - r.y)
        return Math.abs(u) <= r.length / 2 + 12 && Math.abs(v) <= r.width / 2 + 12
      })
    )
      local.push(i)
  }
  return (data: Float32Array, floor: number, center = false) => {
    function limits(indices: number[]) {
      const vals = indices.map((i) => data[i]).sort((a, b) => a - b)
      const low = center ? (vals[Math.floor(vals.length * 0.03)] ?? 0) : 0
      return { low, range: Math.max(floor, (vals[Math.floor(vals.length * 0.98)] ?? 0) - low) }
    }
    const global = limits(sheet),
      near = local.length > 100 ? limits(local) : global
    return data.map(
      (v) => 0.45 * unit((v - global.low) / global.range) + 0.55 * unit((v - near.low) / near.range),
    )
  }
}

export function watercolorFields(rgba: Uint8ClampedArray, areas: Reserve[] = []): Watercolor {
  if (rgba.length !== 4 * N) throw Error('Incomplete watercolor scan.')
  const mass = plane(),
    a = plane(),
    b = plane(),
    active = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    const [l, u, v] = oklab(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2])
    mass[i] = Math.hypot(1 - l, 1.4 * u, 1.4 * v)
    a[i] = u
    b[i] = v
    active[i] = mass[i] > 0.009 ? 1 : 0
  }
  const { x0, x1, y0, y1 } = washBounds(active)
  const bounds = {
    left: (x0 * 210) / W,
    right: ((x1 + 1) * 210) / W,
    top: (y0 * 297) / H,
    bottom: ((y1 + 1) * 297) / H,
  }
  // Extend the interior value through the border before taking derivatives.
  for (let i = 0; i < N; i++) {
    const j = clamp(i % W, x0, x1) + clamp(Math.floor(i / W), y0, y1) * W
    if (i === j) continue
    mass[i] = mass[j]
    a[i] = a[j]
    b[i] = b[j]
    active[i] = 0
  }
  const normalize = calibration(active, areas)
  // Remove scanner grain first. Relative deviations recover pale detail in
  // a heavy wash while a contrast floor prevents boosting nearly flat paper.
  const fine = smooth(mass, 2),
    mid = smooth(fine.slice(), 5),
    broad = smooth(mid.slice(), 22)
  const global = normalize(mid, 0.03, true)
  const variation = smooth(
    mid.map((v, i) => Math.abs(v - broad[i])),
    18,
  )
  const pigment = global.map((v, i) => {
    const local = (mid[i] - broad[i]) / (variation[i] + 0.014)
    return unit(v + 0.18 * Math.tanh(local) + 0.09 * Math.tanh((fine[i] - mid[i]) / 0.012))
  })
  // Structure tensor across all three components. Its minor eigenvector
  // follows the wash, including colour transitions at constant lightness.
  const xx = plane(),
    xy = plane(),
    yy = plane(),
    colour = plane()
  for (const field of [mid, smooth(a, 5), smooth(b, 5)]) {
    for (let i = W + 1; i < N - W - 1; i++) {
      if (i % W === 0 || i % W === W - 1) continue
      const x = field[i + 1] - field[i - 1],
        y = field[i + W] - field[i - W]
      xx[i] += x * x
      xy[i] += x * y
      yy[i] += y * y
      if (field !== mid) colour[i] += x * x + y * y
    }
  }
  for (const f of [xx, xy, yy, colour]) smooth(f, 3)
  const tangent = plane(),
    boundary = plane(),
    deposit = plane(),
    spread = plane()
  for (let i = 0; i < N; i++) {
    const energy = xx[i] + yy[i]
    const coherence = Math.hypot(xx[i] - yy[i], 2 * xy[i]) / (energy + 1e-8)
    tangent[i] = (Math.atan2(-2 * xy[i], yy[i] - xx[i]) / (2 * Math.PI) + 1) % 1
    boundary[i] = Math.sqrt(energy) * coherence
    colour[i] = Math.sqrt(colour[i])
    deposit[i] = Math.max(0, fine[i] - mid[i] - 0.001) + 0.35 * Math.max(0, mid[i] - broad[i] - 0.002)
    // A broad transition with little fine structure permits faster spread.
    spread[i] = Math.max(0, variation[i] - 0.001) / (1 + 120 * boundary[i] + 90 * deposit[i])
  }
  return {
    bounds,
    Pigment: pigment,
    Diffusion: normalize(spread, 0.012),
    Boundaries: normalize(boundary, 0.004),
    Deposits: normalize(deposit, 0.009),
    Direction: tangent,
    'Chromatic variation': normalize(colour, 0.002),
  }
}
