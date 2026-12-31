import type { Path } from './geometry'
import { sample, clamp, N } from './raster'
import { reserveAxes } from './reserve'

export const geometries = ['Parallel', 'Grid', 'Circles', 'Spiral', 'Radial'] as const
export type Geometry = (typeof geometries)[number]
export type ColourPlanes = readonly [Float32Array, Float32Array?]
export const colourMethods = ['Displacement', 'Refraction'] as const
type ColourMethod = (typeof colourMethods)[number]
const tau = Math.PI * 2
const radius = Math.hypot(105, 148.5)
const onPaper = (x: number, y: number) => x >= 0 && x <= 210 && y >= 0 && y <= 297

// Parallel sections are anchored at the same pitch as the lab's grid.
// Extend the rotated lattice far enough to reach all four corners.
export function parallels(pitch: number, angle: number, vertical: boolean) {
  const { rotate, project } = reserveAxes(angle)
  const corners = [project(105, 148.5), project(-105, 148.5)]
  const across = Math.max(...corners.map((p) => Math.abs(vertical ? p.u : p.v)))
  const along = Math.max(...corners.map((p) => Math.abs(vertical ? p.v : p.u)))
  const origin = vertical ? 105 : 148.5
  const lines: Path[] = []
  for (let i = Math.floor((origin - across) / pitch) + 1; i * pitch < origin + across; i++) {
    const line: Path = []
    const offset = i * pitch - origin
    for (let j = 0; j <= Math.ceil(4 * along); j++) {
      const u = j / 2 - along
      const p = vertical ? rotate(offset, u) : rotate(u, offset)
      line.push({ x: p.x + 105, y: p.y + 148.5 })
    }
    lines.push(line)
  }
  return lines
}

function base(geometry: Geometry, pitch: number, angle: number) {
  if (geometry === 'Parallel' || geometry === 'Grid') {
    const paths = parallels(pitch, angle, false)
    if (geometry === 'Grid') paths.push(...parallels(pitch, angle, true))
    return paths
  }
  const turn = (angle * Math.PI) / 180
  const polar = (r: number, t: number) => ({
    x: 105 + r * Math.cos(t + turn),
    y: 148.5 + r * Math.sin(t + turn),
  })
  const lines: Path[] = []
  if (geometry === 'Radial') {
    // Pitch is measured at 90 mm. Keep a pen-width gap around the hub.
    const count = Math.round((90 * tau) / pitch)
    const start = Math.max(2, (0.32 * count) / tau)
    for (let j = 0; j < count; j++) {
      const ray: Path = []
      for (let r = start; r < radius + 1; r += 0.5) ray.push(polar(r, (tau * j) / count))
      lines.push(ray)
    }
  } else if (geometry === 'Circles') {
    for (let r = pitch; r <= radius; r += pitch) {
      const n = Math.max(24, Math.ceil(tau * r * 2))
      const ring = Array.from({ length: n }, (_, i) => polar(r, (tau * i) / n))
      ring.push(ring[0])
      lines.push(ring)
    }
  } else {
    // Archimedean spiral with near-constant sampling distance along the curve.
    const line: Path = []
    const growth = pitch / tau
    for (let t = 0; t * growth < radius; t += Math.min(0.2, 0.5 / Math.hypot(t * growth, growth))) {
      line.push(polar(t * growth, t))
    }
    lines.push(line)
  }
  return lines
}

export function displace(
  planes: ColourPlanes,
  geometry: Geometry,
  amount: number,
  pitch: number,
  angle: number,
) {
  const [a, b] = planes
  const paths = base(geometry, pitch, angle)
  const normal = reserveAxes(angle).rotate(0, -1)
  for (const line of paths)
    for (let i = 0; i < line.length; i++) {
      const { x, y } = line[i]
      // Continue the sampled displacement past the page edge, so a curve
      // leaving the sheet cannot suddenly jump back to an unwarped point.

      const d = amount * sample(a, x, y)
      if (b) line[i] = { x: x + d, y: y - amount * sample(b, x, y) }
      else if (geometry === 'Parallel' || geometry === 'Grid')
        line[i] = { x: x + d * normal.x, y: y + d * normal.y }
      else {
        const dx = x - 105,
          dy = y - 148.5,
          r = Math.hypot(dx, dy)
        if (!r) continue
        // Scalar fields expand rings and bend spokes sideways.
        const shift = geometry === 'Radial' ? d : Math.max(-r * 0.9, d)
        line[i] =
          geometry === 'Radial'
            ? { x: x - (shift * dy) / r, y: y + (shift * dx) / r }
            : { x: x + (shift * dx) / r, y: y + (shift * dy) / r }
      }
    }
  return paths
}

function refract(planes: ColourPlanes, amount: number, pitch: number, angle: number, carry: number) {
  // Carry is the distance over which an isolated bend decays to 1/e.
  // A zero decay rate leaves the ray at its new heading indefinitely.
  const retain = carry === Infinity ? 1 : Math.exp(-0.5 / carry)
  const [a, b] = planes
  // The refractive index varies with scalar intensity or a signed blend
  // of the two chromatic components. A uniform field gives a straight ray regardless of its value.
  const index = b ? a.map((value, i) => value * 0.8 + b[i] * 0.6) : a
  const { rotate } = reserveAxes(angle)
  const { x: dx, y: dy } = rotate(1, 0)
  const rays: Path[] = []
  for (const line of parallels(pitch, angle, false)) {
    const ray: Path = []
    let slope = 0,
      shift = 0
    for (const p of line) {
      const x = p.x - dy * shift,
        y = p.y + dx * shift
      if (!onPaper(x, y)) {
        if (ray.length) break
        continue
      }
      ray.push({ x, y })
      // Differentiate across the current ray. Integrate the change of
      // heading and then the lateral offset every half millimetre.
      const length = Math.hypot(1, slope)
      const nx = (-dy - dx * slope) / length,
        ny = (dx - dy * slope) / length
      const gradient = (sample(index, x + nx, y + ny) - sample(index, x - nx, y - ny)) / 2
      slope = clamp(retain * slope + 0.5 * amount * 0.24 * gradient * length, -1.5, 1.5)
      shift += slope * 0.5
    }
    if (ray.length > 1) rays.push(ray)
  }
  return rays
}

export interface WaveResponse {
  activity: Float32Array
  adaptation: number
  interference: boolean
}

// A driven wave front in drawing coordinates. Advance half a millimetre
// along the sheet on a fixed 1 mm transverse grid, independently of pen pitch.
function waves(
  planes: ColourPlanes,
  amount: number,
  pitch: number,
  angle: number,
  carry: number,
  wavelength: number,
  response?: WaveResponse,
) {
  const [a, b] = planes
  const lines = parallels(pitch, angle, false)
  const { rotate, project } = reserveAxes(angle)
  const { x: dx, y: dy } = rotate(1, 0)
  const across = Math.max(Math.abs(project(105, 148.5).v), Math.abs(project(-105, 148.5).v))
  const n = Math.ceil(2 * across) + 3
  const origin = across + 1
  const offsets = lines.map(([p]) => origin + project(p.x - 105, p.y - 148.5).v)
  const first = { ...lines[0][0] }
  // Propagate signed palette axes independently before limiting the combined
  // displacement. Opposite excursions can cancel, including at a crossing.
  const split = response?.interference
  if (split && !b) throw Error('Interference needs two colour axes.')
  function propagate(a: Float32Array, b: Float32Array | undefined, period: number) {
    const front = new Float64Array(lines.length * lines[0].length)
    let real = new Float64Array(n),
      imag = new Float64Array(n)
    let nextR = real.slice(),
      nextI = imag.slice()
    const decay = Math.exp(-0.5 / carry)
    const phase = Math.PI / period
    for (let j = 0; j < lines[0].length; j++) {
      for (let i = 1; i < n - 1; i++) {
        const x = first.x + (dx * j) / 2 - dy * (i - offsets[0]),
          y = first.y + (dy * j) / 2 + dx * (i - offsets[0])
        // A complex Laplacian spreads phase across adjacent lines. The real
        // component damps fine detail and keeps the explicit step stable.
        const dr = real[i - 1] + real[i + 1] - 2 * real[i],
          di = imag[i - 1] + imag[i + 1] - 2 * imag[i]
        let u = real[i] + 0.1 * dr - 0.17 * di,
          v = imag[i] + 0.1 * di + 0.17 * dr
        if (onPaper(x, y)) {
          // Colour changes excite both quadratures, even at normal incidence.
          const along = (f: Float32Array) => sample(f, x + dx, y + dy) - sample(f, x - dx, y - dy)
          const cross = (f: Float32Array) => sample(f, x - dy, y + dx) - sample(f, x + dy, y - dx)
          u += 0.25 * (along(a) + (b ? cross(b) : 0))
          v += 0.25 * (cross(a) - (b ? along(b) : 0))
        }
        const activity = response ? sample(response.activity, x, y) : 0
        const step = response ? phase * (1 + response.adaptation * (1.7 * activity - 0.45)) : phase
        const c = Math.cos(step) * decay,
          s = Math.sin(step) * decay
        nextR[i] = u * c - v * s
        nextI[i] = u * s + v * c
      }
      ;[real, nextR] = [nextR, real]
      ;[imag, nextI] = [nextI, imag]
      for (let k = 0; k < lines.length; k++) {
        const t = offsets[k],
          i = Math.floor(t)
        const value = real[i] + (real[i + 1] - real[i]) * (t - i)
        front[j * lines.length + k] = value
      }
    }
    return front
  }
  const main = propagate(a, split ? undefined : b, wavelength)
  const second = split ? propagate(b!, undefined, wavelength * 0.74) : undefined
  for (let k = 0; k < lines.length; k++) {
    for (let j = 0; j < lines[k].length; j++) {
      const p = lines[k][j]
      const i = j * lines.length + k
      const value = second ? 0.8 * (main[i] + second[i]) : main[i]
      const gain = response ? 0.12 + 0.88 * Math.min(1, 3 * sample(response.activity, p.x, p.y)) : 1
      const shift = amount * 24 * gain * Math.tanh(3 * value)
      p.x -= dy * shift
      p.y += dx * shift
    }
  }
  return lines
}

export function colourPaths(
  method: ColourMethod,
  planes: ColourPlanes | undefined,
  geometry: Geometry,
  amount: number,
  pitch: number,
  angle: number,
  carry = 50,
  wavelength = 0,
  response?: WaveResponse,
) {
  if (
    (response &&
      (response.activity.length !== N || !(response.adaptation >= 0 && response.adaptation <= 1))) ||
    !(carry > 0) ||
    !Number.isFinite(wavelength) ||
    wavelength < 0 ||
    !Number.isFinite(pitch) ||
    pitch < 0.5 ||
    !Number.isFinite(amount) ||
    !Number.isFinite(angle) ||
    !planes ||
    planes[0].length !== N ||
    (planes[1] && planes[1].length !== N) ||
    !geometries.includes(geometry)
  )
    throw Error('Invalid colour field or geometry.')
  return method === 'Displacement'
    ? displace(planes, geometry, amount * 15, pitch, angle)
    : wavelength
      ? waves(planes, amount, pitch, angle, carry, wavelength, response)
      : refract(planes, amount, pitch, angle, carry)
}
