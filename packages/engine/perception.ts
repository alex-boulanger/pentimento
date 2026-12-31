import { diffusionPaths } from './diffusion'
import type { Watercolor } from './watercolor'
import { opticalMethods, caustics, chromaticMoire, adaptDensity } from './optics'
import { colourMethods, colourPaths, type WaveResponse, type ColourPlanes, type Geometry } from './chromatic'
import { clamp, sample, smooth, W, H, N } from './raster'
import { fieldDrawing } from './fields'
import { machineJob } from './drawbot'
import { drawingLength, type Path, type Point } from './geometry'
import { reserveStrip, stripFrame, sutureSettings } from './suture'
import { reserveAxes, type Reserve } from './reserve'
import { optimize } from './optimize'

const { paper, pen } = sutureSettings
export const experiments = ['Relief', 'Vortex', 'Orbit'] as const
export const drawingMethods = [
  'Relief',
  'Diffusion',
  'Vortex',
  'Orbit',
  ...colourMethods,
  ...opticalMethods,
] as const
export type Experiment = (typeof drawingMethods)[number]
export const deformations = ['Height', 'Current', 'Gravity'] as const
export type Deformation = (typeof deformations)[number]
export interface StudySettings {
  fronts?: number
  watercolor?: Watercolor
  density?: number
  lensRadius?: number
  crossing?: number
  response?: WaveResponse
  heightField?: Float32Array
  wavelength?: number
  carry?: number
  geometry?: Geometry
  planes?: ColourPlanes
  deformation?: Deformation
  angle?: number
  spacing?: number
  offset?: number
  horizontal?: number
  smoothing?: number
  noise?: number
  overlap?: number
  method: Experiment
  scale: number
  amount: number
  allowance: number
}
// Extract a continuous, signed displacement from the actual painting.
// Normalized convolution keeps white margins out of the wash. Compare two
// scales to retain faint blooms within a broad region of darker pigment.
function washField(maps: Uint8Array, scale: number) {
  const raw = maps.subarray(16 * N)
  const radius = [8, 15, 28][scale]
  function average(r: number) {
    const support = smooth(
      Float32Array.from(raw, (v) => (v >= 7 ? 1 : 0)),
      r,
    )
    const pigment = smooth(
      Float32Array.from(raw, (v) => (v >= 7 ? v / 255 : 0)),
      r,
    )
    for (let i = 0; i < N; i++) pigment[i] /= Math.max(0.0001, support[i])
    return { pigment, support }
  }
  const { pigment, support } = average(radius)
  const broad = average(radius * 3).pigment
  const values: number[] = []
  for (let i = 0; i < N; i += 7) if (raw[i] >= 7) values.push(pigment[i])
  if (!values.length) return new Float32Array(N)
  values.sort((a, b) => a - b)
  const lo = values[Math.floor(values.length * 0.05)],
    hi = values[Math.floor(values.length * 0.95)]
  const range = Math.max(0.12, hi - lo)
  for (let i = 0; i < N; i++) {
    const local = pigment[i] - broad[i]
    const global = pigment[i] - (lo + hi) / 2
    const fade = clamp(support[i] * 25, 0, 1)
    pigment[i] = fade * Math.tanh((global * 0.65 + local * 0.95) / range)
  }
  return pigment
}

// Treat edge direction as an axis. Averaging doubled angles keeps opposite
// tangents aligned, even across a hue change or a pale patch of pigment.
function currentField(maps: Uint8Array, { scale, angle = 0, noise = 0.25 }: StudySettings) {
  const base = scale * 5 * N
  const along = new Float32Array(N),
    across = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const a = 2 * Math.PI * (maps[base + 4 * N + i] / 255 - angle / 180)
    const strength = maps[base + i] / 255
    along[i] = strength * Math.cos(a)
    across[i] = strength * Math.sin(a)
  }
  const radius = [12, 22, 36][scale]
  smooth(along, radius)
  smooth(across, radius)
  const wash = washField(maps, scale)
  for (let i = 0; i < N; i++) {
    const wave = wash[i] * 2
    const tangent = across[i] / (0.09 + Math.hypot(along[i], across[i]) + 0.55 * along[i])
    across[i] = (1 - noise) * tangent + noise * wave
  }
  return across
}

// Advect the whole grid through the same smooth pigment gradient. Small
// steps bend neighbouring lines around a deposit without snapping to its peak.
function gravityField(tone: Float32Array, { scale, amount }: StudySettings) {
  const radius = [28, 48, 72][scale]
  // Exclude the paper margin so the sheet border cannot act as a lens.
  const support = smooth(
    tone.map((v) => (v < 0.025 ? 0 : 1)),
    radius,
  )
  const mass = smooth(
    tone.map((v) => (v < 0.025 ? 0 : v)),
    radius,
  )
  for (let i = 0; i < N; i++) mass[i] /= Math.max(0.001, support[i])
  const dx = new Float32Array(N),
    dy = new Float32Array(N)
  const d = radius / 4
  for (let y = d; y < H - d; y++) {
    for (let x = d; x < W - d; x++) {
      const i = y * W + x
      const gx = mass[i + d] - mass[i - d],
        gy = mass[i + d * W] - mass[i - d * W]
      // Give soft washes more pull while limiting speed near sharp deposits.
      const gain = clamp(support[i] * 2, 0, 1) / (0.07 + Math.hypot(gx, gy))
      dx[i] = gx * gain
      dy[i] = gy * gain
    }
  }
  smooth(dx, d)
  smooth(dy, d)
  const step = amount * radius * 0.044
  return (x: number, y: number) => {
    const startX = x,
      startY = y
    for (let i = 0; i < 10; i++) {
      const vx = sample(dx, x, y),
        vy = sample(dy, x, y)
      x += step * vx
      y += step * vy
    }
    // Retain some of the original pitch where many points converge.
    return { x: 0.7 * x + 0.3 * startX, y: 0.7 * y + 0.3 * startY }
  }
}

function sections(maps: Uint8Array, tone: Float32Array, settings: StudySettings) {
  const { deformation = 'Height', amount, angle = 0, spacing = 1.4, horizontal = 0 } = settings
  const { rotate, project } = reserveAxes(angle)
  const corner = project(104, 147.5),
    opposite = project(104, -147.5)
  const halfWidth = Math.ceil(2 * Math.max(Math.abs(corner.u), Math.abs(opposite.u)))
  const halfHeight = Math.max(Math.abs(corner.v), Math.abs(opposite.v))
  const rows: Path[] = []
  const field = deformation === 'Current' ? currentField(maps, settings) : undefined
  const attract = deformation === 'Gravity' ? gravityField(tone, settings) : undefined
  const relief = deformation === 'Height'
  // Preserve the local zero height of a wash, ignoring the surrounding paper.
  const baseline = relief
    ? smooth(
        tone.map((v) => (v < 0.025 ? 0 : v)),
        32,
      )
    : undefined
  const support = relief
    ? smooth(
        tone.map((v) => (v < 0.025 ? 0 : 1)),
        32,
      )
    : undefined
  const horizon = new Float32Array(2 * halfWidth + 1).fill(Infinity)
  function sheetPoint(u: number, v: number) {
    const p = rotate(u, v)
    return { x: 105 + p.x, y: 148.5 + p.y }
  }
  for (let v = halfHeight; v >= -halfHeight; v -= spacing) {
    let line: Path = []
    let drift = 0
    function flush() {
      if (line.length > 1) rows.push(line)
      line = []
    }
    for (let i = 0; i <= 2 * halfWidth; i++) {
      const u = (i - halfWidth) / 2
      let top = v
      if (field) {
        // Integrate in 0.5 mm steps. A gentle return to the starting row
        // prevents accumulated drift from emptying one side of the sheet.
        const p = sheetPoint(u - 0.25, v + drift)
        const slope = sample(field, p.x, p.y)
        drift += 0.5 * (1.55 * amount * slope - drift / 32)
        top = Math.min(v + drift, horizon[i] - 0.38)
        drift = top - v
        horizon[i] = top
      }
      const { x, y } = sheetPoint(u, top)
      const z = sample(tone, x, y)
      if (x < 1 || x > 209 || y < 1 || y > 296 || z < 0.025) {
        flush()
        continue
      }
      if (attract) {
        line.push(attract(x, y))
        continue
      }
      if (baseline && support) {
        const coverage = sample(support, x, y)
        const local = sample(baseline, x, y) / Math.max(0.001, coverage)
        const height = amount * 60 * (z - local) * clamp((coverage - 0.5) * 2, 0, 1)
        top = Math.min(v - height, horizon[i] - 0.38)
        horizon[i] = top
        // Shift along the section using a broad field at the projected
        // position, so neighbouring folds share the same horizontal warp.
        const p = sheetPoint(u, top)
        const shift = horizontal * sample(baseline, p.x, p.y)
        line.push(sheetPoint(u + shift, top))
      } else line.push({ x, y })
    }
    flush()
  }
  return rows
}

// Intersect each segment with the sheet and the rotated registration inset.
// Every re-entry starts a new stroke, including after an occluded relief fold.
function clip(
  marks: Path[],
  allowance: number,
  mask?: Reserve,
  overlap = 0,
  maps?: Uint8Array,
  tails: Path[] = [],
  ink?: Reserve,
) {
  const frame = mask && stripFrame(reserveStrip(mask))
  // Coincident insets must generate the same points as a single selection.
  const coincident =
    mask &&
    ink &&
    mask.x === ink.x &&
    mask.y === ink.y &&
    mask.length === ink.length &&
    mask.width === ink.width &&
    mask.angle === ink.angle
  const extra = ink && !coincident ? stripFrame(reserveStrip(ink)) : undefined
  const inset = allowance + pen.width / 2 + 0.001
  const margin = paper.margin + pen.width / 2 + 0.001
  const clearance = (m: Reserve, f: ReturnType<typeof stripFrame>, p: Point) =>
    Math.min(
      m.length / 2 - inset - Math.abs(f.along(p.x, p.y)),
      m.width / 2 - inset - Math.abs(f.across(p.x, p.y)),
    )
  const reserveRoom = (p: Point) => (frame && mask ? clearance(mask, frame, p) : -Infinity)
  const inkRoom = (p: Point) => (extra && ink ? clearance(ink, extra, p) : -Infinity)
  const room = (p: Point) =>
    Math.min(
      p.x - margin,
      210 - margin - p.x,
      p.y - margin,
      297 - margin - p.y,
      mask || ink ? Math.max(reserveRoom(p), inkRoom(p)) : Infinity,
    )
  // Between two samples the pen can cross two separate insets, even
  // if the gap is much smaller than the sampling step. Split at the
  // midpoint of each interval so the boundary search sees every change.
  function splitGaps(line: Path) {
    if (!frame || !extra || !mask || !ink) return line
    const result: Path = [line[0]]
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i]
      const cuts = [0, 1]
      function crossings(m: Reserve, f: ReturnType<typeof stripFrame>) {
        for (const [project, half] of [
          [f.along, m.length / 2 - inset],
          [f.across, m.width / 2 - inset],
        ] as const) {
          const start = project(a.x, a.y),
            end = project(b.x, b.y)
          if (start === end) continue
          for (const edge of [-half, half]) {
            const t = (edge - start) / (end - start)
            if (t > 0 && t < 1 && !cuts.includes(t)) cuts.push(t)
          }
        }
      }
      crossings(mask, frame)
      crossings(ink, extra)
      if (cuts.length > 3) {
        cuts.sort((x, y) => x - y)
        for (let j = 1; j < cuts.length; j++) {
          const t = (cuts[j - 1] + cuts[j]) / 2
          result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
        }
      }
      result.push(b)
    }
    return result
  }
  // Continue the original sheet curve. Never extrapolate a straight tail
  // or accept a run that merely grazes the mask. Read unblurred visible
  // pigment beyond the seam before authorising any ink outside the inset.
  const candidates: { run: Path; before: boolean; tail: Path; visible: Path; quality: number }[] = []
  function continuation(line: Path, run: Path, index: number, step: number) {
    const start = step < 0 ? run[0] : run.at(-1)!
    if (!frame || !maps || reserveRoom(start) < -0.001 || overlap <= pen.width / 2 + 0.001) return
    const tail: Path = []
    let prev = start,
      travel = 0,
      outside = 0,
      score = 0,
      count = 0,
      maxDepth = 0
    const limit = overlap - pen.width / 2 - 0.001
    outer: for (let i = index; i >= 0 && i < line.length; i += step) {
      const target = line[i],
        dx = target.x - prev.x,
        dy = target.y - prev.y
      const length = Math.hypot(dx, dy)
      if (!length) continue
      const n = Math.ceil(length / 0.25)
      for (let j = 1; j <= n; j++) {
        const p = { x: prev.x + (dx * j) / n, y: prev.y + (dy * j) / n }
        travel += length / n
        const depth = -reserveRoom(p) - inset
        if (travel > 3 * inset + overlap || room(p) > 0 || inkRoom(p) >= 0 || depth > limit) break outer
        if (depth > 0) {
          maxDepth = Math.max(maxDepth, depth)
          outside += length / n
          if (outside > limit) break outer
          if (depth >= Math.min(0.4, limit * 0.5)) {
            const pixel = Math.floor((p.y * H) / 297) * W + Math.floor((p.x * W) / 210)
            const pigment = maps[16 * N + pixel] / 255
            if (pigment < 0.04) break outer
            const angle = (maps[9 * N + pixel] * Math.PI) / 255
            const alignment = Math.abs((dx * Math.cos(angle) + dy * Math.sin(angle)) / length)
            const edge = maps[15 * N + pixel] / 255
            // Prefer a crossing that follows a persistent edge to one
            // that cuts across it, even when both pass through dark paint.
            const support = pigment * 0.65 + edge * (alignment * 0.85 - 0.15)
            if (count > 0 && support < 0.12) break outer
            score += support
            count++
          }
        } else if (outside > 0) break outer
        tail.push(p)
      }
      prev = target
    }
    if (!count || score / count < 0.26 || outside < Math.min(0.5, limit * 0.5)) return
    // A long grazing curve can travel several millimetres without
    // ever moving appreciably into the paint.
    const directness = maxDepth / outside
    if (directness < 0.25) return
    const quality = (score / count) * (0.65 + 0.35 * directness)
    // Let weaker continuations die away sooner.
    const end = tail.findIndex((p) => -reserveRoom(p) - inset > limit * Math.min(1, quality * 1.6))
    if (end >= 0) tail.length = end
    if (!tail.length || frame.contains(tail.at(-1)!.x, tail.at(-1)!.y)) return

    const first = tail.findIndex((p) => !frame.contains(p.x, p.y))
    const a = tail[first - 1] ?? start,
      b = tail[first]
    const fraction = (reserveRoom(a) + inset) / (reserveRoom(a) - reserveRoom(b))
    const seam = { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction }
    candidates.push({ run, before: step < 0, tail, visible: [seam, ...tail.slice(first)], quality })
  }
  const strokes: Path[] = []
  for (const mark of marks) {
    let line = splitGaps(mark)
    // Start a partially clipped ring outside the window. Otherwise the
    // arbitrary first vertex splits one visible arc into two pen strokes.
    const first = line[0],
      last = line.at(-1)!
    if (first.x === last.x && first.y === last.y && room(first) >= 0) {
      const cut = line.findIndex((p) => room(p) < 0)
      if (cut > 0) line = [...line.slice(cut), ...line.slice(1, cut + 1)]
    }
    let run: Path = [],
      from = -1
    for (let i = 0; i < line.length; i++) {
      const p = line[i],
        q = line[i - 1],
        inside = room(p) >= 0
      if (q && inside !== room(q) >= 0) {
        let a = inside ? p : q,
          b = inside ? q : p
        for (let j = 0; j < 12; j++) {
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          if (room(mid) >= 0) a = mid
          else b = mid
        }
        if (inside) from = i - 1
        run.push(a)
      }
      if (inside) run.push(p)
      if (!inside || i === line.length - 1) {
        if (run.length > 1 && drawingLength([run]) >= 5) {
          continuation(line, run, from, -1)
          continuation(line, run, inside ? line.length : i, 1)
          strokes.push(run)
        }
        from = -1
        run = []
      }
    }
  }
  // Rank all candidates before claiming space, independently of stroke
  // generation order. Keep the winning curve attached to its own stroke.
  candidates.sort(
    (a, b) => b.quality - a.quality || a.visible[0].y - b.visible[0].y || a.visible[0].x - b.visible[0].x,
  )
  for (const { run, before, tail, visible } of candidates) {
    const seam = visible[0]
    if (tails.some(([p]) => Math.hypot(p.x - seam.x, p.y - seam.y) < 4)) continue
    // Samples are at most 0.25 mm apart. Avoid converging onto another tail.
    if (
      tails.some(
        (other) =>
          Math.hypot(other[0].x - seam.x, other[0].y - seam.y) < 2 * overlap + 1 &&
          visible.some((p) => other.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.6)),
      )
    )
      continue
    if (before) run.unshift(...tail.reverse())
    else run.push(...tail)
    tails.push(visible)
  }
  return strokes
}

export function drawStudy(
  maps: Uint8Array,
  mask: Reserve | undefined,
  settings: StudySettings,
  ink?: Reserve,
) {
  const { method, scale, amount, allowance, deformation = 'Height' } = settings
  const height = method === 'Relief' && deformation === 'Height'
  const optical = method === 'Caustics' || method === 'Chromatic Moiré'
  const chromatic = optical || method === 'Displacement' || method === 'Refraction'
  const { density = 0, lensRadius = 8, crossing = 6 } = settings
  if (
    maps.length !== 17 * N ||
    (settings.fronts !== undefined &&
      (!Number.isInteger(settings.fronts) || settings.fronts < 6 || settings.fronts > 60)) ||
    !(density >= -1 && density <= 1) ||
    !(lensRadius >= 2 && lensRadius <= 15) ||
    !(crossing >= 1 && crossing <= 45) ||
    (settings.heightField && settings.heightField.length !== N) ||
    !drawingMethods.includes(method) ||
    !deformations.includes(deformation) ||
    ![0, 1, 2].includes(scale) ||
    ![amount, allowance, ...Object.values(mask ?? {}), ...Object.values(ink ?? {})].every(Number.isFinite) ||
    amount < (height || chromatic ? -1 : 0) ||
    amount > 1 ||
    ![settings.angle ?? 0, settings.spacing ?? 1.4, settings.overlap ?? 0].every(Number.isFinite) ||
    !Number.isFinite(settings.offset ?? 0) ||
    Math.abs(settings.offset ?? 0) > 10 ||
    (settings.spacing ?? 1.4) < 0.5 ||
    (settings.spacing ?? 1.4) > (chromatic ? 14 : 5) ||
    (settings.overlap ?? 0) < 0 ||
    (settings.overlap ?? 0) > 8 ||
    !Number.isFinite(settings.horizontal ?? 0) ||
    Math.abs(settings.horizontal ?? 0) > 10 ||
    !Number.isFinite(settings.smoothing ?? 0) ||
    (settings.smoothing ?? 0) < 0 ||
    (settings.smoothing ?? 0) > 8 ||
    !Number.isFinite(settings.noise ?? 0) ||
    (settings.noise ?? 0) < 0 ||
    (settings.noise ?? 0) > 1 ||
    allowance < 0
  )
    throw Error('Invalid study settings.')
  let marks: Path[]
  if (method === 'Diffusion') marks = diffusionPaths(settings.watercolor, amount, settings.fronts ?? 28)
  else if (optical) {
    const { planes, spacing = 1.6, angle = 0 } = settings
    if (!planes || planes[0].length !== N) throw Error('Missing optical field.')
    marks =
      method === 'Caustics'
        ? caustics(planes[0], amount, spacing, angle, lensRadius)
        : chromaticMoire(planes, amount, spacing, angle, crossing)
  } else if (chromatic) {
    marks = colourPaths(
      method,
      settings.planes,
      settings.geometry ?? 'Grid',
      amount,
      settings.spacing ?? 5,
      settings.angle ?? 0,
      settings.carry,
      settings.wavelength,
      settings.response,
    )
  } else {
    const tone = smooth(
      height && settings.heightField
        ? settings.heightField.slice()
        : Float32Array.from(maps.subarray(16 * N), (v) => v / 255),
      height && settings.smoothing !== undefined
        ? Math.round((settings.smoothing * W) / 210)
        : [2, 5, 10][scale],
    )
    if (method === 'Relief') marks = sections(maps, tone, settings)
    else {
      const read = (x: number, y: number) => sample(tone, x, y)
      const wash = washField(maps, scale)
      marks = fieldDrawing(
        method,
        read,
        (x, y) => sample(wash, x, y),
        amount,
        settings.spacing ?? 1.4,
        settings.angle ?? 0,
      )
    }
  }
  marks = adaptDensity(marks, maps, density)
  // Translate finished curves once. The scan, masks and overlap sampling
  // stay in sheet coordinates. Unoriented drawings use the page vertical.
  if (settings.offset) {
    const vertical =
      method === 'Diffusion' ||
      method === 'Orbit' ||
      (method === 'Displacement' && settings.geometry === 'Circles')
    const delta = reserveAxes(vertical ? 0 : (settings.angle ?? 0)).rotate(0, settings.offset)
    marks = marks.map((line) => line.map((p) => ({ x: p.x + delta.x, y: p.y + delta.y })))
  }
  const sheet = clip(marks, 0)
  const tails: Path[] = []
  const paths = optimize(
    mask || ink ? clip(sheet, allowance, mask, settings.overlap ?? 0, maps, tails, ink) : sheet,
    false,
  )
  const job = paths.length
    ? machineJob(paths, { ...sutureSettings, maxDrawingLength: Infinity, maxStrokes: Infinity }, false, true)
    : undefined
  return { sheet, job, tails }
}
