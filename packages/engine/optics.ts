import { displace, parallels, type ColourPlanes } from './chromatic'
import type { Path } from './geometry'
import { sample, smooth, W, H, N } from './raster'

export const opticalMethods = ['Caustics', 'Chromatic Moiré'] as const

// A thin lens bends in both sheet axes. Where adjacent samples focus past
// one another the projected line folds back, forming a visible caustic.
export function caustics(field: Float32Array, focus: number, spacing: number, angle: number, radius: number) {
  const lens = smooth(field.slice(), Math.round((radius * W) / 210))
  const lines = parallels(spacing, angle, false)
  const d = radius * 0.5
  // Calibrate against the sheet, so faded gradients can focus too.
  // Ignore paper and keep an absolute floor for nearly flat scans.
  const slopes: number[] = []
  for (let y = d; y < 297 - d; y += 2)
    for (let x = d; x < 210 - d; x += 2) {
      const slope = Math.hypot(
        sample(lens, x + d, y) - sample(lens, x - d, y),
        sample(lens, x, y + d) - sample(lens, x, y - d),
      )
      if (slope > 0.002) slopes.push(slope)
    }
  slopes.sort((a, b) => a - b)
  const knee = Math.max(0.065, slopes[Math.floor(slopes.length * 0.9)] ?? 0)

  for (const line of lines)
    for (const p of line) {
      const { x, y } = p
      const gx = sample(lens, x + d, y) - sample(lens, x - d, y)
      const gy = sample(lens, x, y + d) - sample(lens, x, y - d)
      const gain = (focus * radius * 2.4) / Math.hypot(knee, gx, gy)
      p.x += gain * gx
      p.y += gain * gy
    }
  return lines
}

// Equal pitch produces long beats. Each screen keeps its own normal and
// signed colour component, so the two systems can slip past one another.
export function chromaticMoire(
  planes: ColourPlanes,
  strength: number,
  spacing: number,
  angle: number,
  crossing: number,
) {
  const [a, b] = planes
  if (!b || b.length !== N) throw Error('Moiré requires two colour axes.')
  return [
    ...displace([a], 'Parallel', strength * 12, spacing, angle - crossing / 2),
    ...displace([b], 'Parallel', strength * 12, spacing, angle + crossing / 2),
  ]
}

// Along each axis, integrate the difference between pigment and its
// neighbourhood. The derivative of the shift is negative in dark bands.
// Two successive shears with monotone spacing preserve connected paths.
function compression(tone: Float32Array, vertical: boolean, strength: number) {
  const n = vertical ? H : W,
    rows = vertical ? W : H
  const stride = vertical ? W : 1,
    step = vertical ? 297 / H : 210 / W
  const radius = Math.round(24 / step)
  const delta = new Float32Array(N)
  const sum = new Float64Array(n + 2 * radius + 1)
  for (let row = 0; row < rows; row++) {
    const start = vertical ? row : row * W
    for (let i = 0; i < n + 2 * radius; i++)
      sum[i + 1] = sum[i] + tone[start + stride * Math.max(0, Math.min(n - 1, i - radius))]
    let shift = 0
    for (let i = 0; i < n; i++) {
      const index = start + stride * i
      const average = (sum[i + 2 * radius + 1] - sum[i]) / (2 * radius + 1)
      if (i) shift += (average - tone[index]) * step
      delta[index] = shift
    }
    // Anchor the sheet edges and bound drift across large washes.
    const end = delta[start + stride * (n - 1)]
    for (let i = 0; i < n; i++) {
      const index = start + stride * i
      delta[index] = strength * 6 * Math.tanh((delta[index] - (end * i) / (n - 1)) / 8)
    }
  }
  return delta
}

export function adaptDensity(lines: Path[], maps: Uint8Array, strength: number) {
  if (!strength) return lines
  const pigment = smooth(
    Float32Array.from(maps.subarray(16 * N), (v) => v / 255),
    12,
  )
  const dx = compression(pigment, false, strength),
    dy = compression(pigment, true, strength)
  return lines.map((line) =>
    line.map((p) => {
      const x = p.x + sample(dx, p.x, p.y)
      return { x, y: p.y + sample(dy, x, p.y) }
    }),
  )
}
