import { reserveStrip, stripFrame } from './suture'
import type { Reserve } from './reserve'
import type { Point } from './geometry'

type Scan = Pick<ImageData, 'width' | 'height' | 'data'>
type Colour = [number, number, number]
const norm = (c: Colour) => Math.hypot(...c) / Math.sqrt(3)
const unit = (v: number) => Math.max(0, Math.min(1, v))
export type ExtensionAnalysis = ReturnType<typeof analyzeExtension>

export function analyzeExtension(scan: Scan, mask: Reserve, prediction?: Scan) {
  const { width, height, data } = scan
  if (
    !width ||
    !height ||
    data.length !== width * height * 4 ||
    !Object.values(mask).every(Number.isFinite) ||
    mask.length > 297 ||
    mask.width > 210
  )
    throw Error('Invalid extension input.')
  const frame = stripFrame(reserveStrip(mask))
  const a = mask.length / 2,
    b = mask.width / 2
  // Only visible pixel centres can contribute, including in the texture windows.
  function sample(x: number, y: number, guard = 0): Colour | undefined {
    const i = Math.floor((x * width) / 210),
      j = Math.floor((y * height) / 297)
    if (
      i < 0 ||
      j < 0 ||
      i >= width ||
      j >= height ||
      frame.contains(((i + 0.5) * 210) / width, ((j + 0.5) * 297) / height, -guard)
    )
      return
    const n = (j * width + i) * 4
    return [0, 1, 2].map((k) => ((255 - data[n + k]) * data[n + 3]) / 255) as Colour
  }

  // Estimate the paper colour and scanner grain before stretching contrast.
  // Samples use the same physical pitch at draft and production resolution.
  const visible: Colour[] = [],
    near: Colour[] = [],
    grain: number[] = []
  const percentile = (values: number[], fraction: number) =>
    values.sort((a, b) => a - b)[Math.floor((values.length - 1) * fraction)] ?? 0
  for (let x = 1; x < 210; x += 2)
    for (let y = 1; y < 297; y += 2) {
      const rgb = sample(x, y, 0.45)
      if (!rgb) continue
      visible.push(rgb)
      if (frame.contains(x, y, -12)) near.push(rgb)
      const neighbour = sample(x + 210 / width, y, 0.45)
      if (neighbour) grain.push(norm(rgb.map((v, k) => v - neighbour[k]) as Colour))
    }
  const paper = [0, 1, 2].map((k) =>
    percentile(
      visible.map((c) => c[k]),
      0.025,
    ),
  )
  const noise = Math.max(0.65, percentile(grain, 0.35))
  const signal = (rgb: Colour) => norm(rgb.map((v, k) => Math.max(0, v - paper[k])) as Colour)
  const tones = visible.map(signal)
  const floor = Math.max(noise * 1.6, percentile(tones, 0.01))
  const dark = percentile(tones, 0.975)
  const nearby = near.map(signal)
  const localLow = Math.max(floor, percentile(nearby, 0.08))
  const localHigh = percentile(nearby, 0.94)
  function weight(rgb: Colour) {
    const v = signal(rgb)
    const global = unit((v - floor) / Math.max(noise * 4, dark - floor))
    if (localHigh - localLow < noise * 3) return global
    const local = unit((v - localLow) / (localHigh - localLow))
    return 0.65 * global + 0.35 * local
  }
  // Suture compares colours as well as strength. Scale their paper-relative
  // vectors together to retain hue, even for near-white paint.
  function normalize(rgb: Colour): Colour {
    const gain = (100 * weight(rgb)) / Math.max(noise, signal(rgb))
    return rgb.map((v, k) => 255 - Math.max(0, v - paper[k]) * gain) as Colour
  }

  // Structure tensors in RGB preserve boundaries between equally bright hues.
  // Estimate mark scale from how much contrast survives at the finer radius.
  function arrival(u: number, v: number, nu: number, nv: number) {
    const p = frame.point(u, v)
    let xx = 0,
      xy = 0,
      yy = 0,
      fine = 0,
      coarse = 0,
      n = 0
    const colour: Colour = [0, 0, 0]
    // Keep interpolation and registration fringes out of direction estimates.
    const guard = 0.45
    for (const radius of [0.55, 2])
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          const q = frame.point(
            u + nu * (radius * 2 + guard) + i * radius,
            v + nv * (radius * 2 + guard) + j * radius,
          )
          const rgb = sample(q.x, q.y, guard)
          if (!rgb) continue
          n++
          for (let k = 0; k < 3; k++) colour[k] += rgb[k]
          const l = sample(q.x - radius, q.y, guard),
            r = sample(q.x + radius, q.y, guard)
          const t = sample(q.x, q.y - radius, guard),
            d = sample(q.x, q.y + radius, guard)
          // Project eight equally spaced samples onto the two gradient axes.
          // Orthogonal differences alone rotate narrow diagonal bands at the
          // coarser radius and can point a stroke at a neighbouring band.
          const h = radius * Math.SQRT1_2
          const nw = sample(q.x - h, q.y - h, guard),
            se = sample(q.x + h, q.y + h, guard)
          const ne = sample(q.x + h, q.y - h, guard),
            sw = sample(q.x - h, q.y + h, guard)
          if (!l || !r || !t || !d || !nw || !se || !ne || !sw) continue
          for (let k = 0; k < 3; k++) {
            const down = (se[k] - nw[k]) * Math.SQRT1_2
            const up = (ne[k] - sw[k]) * Math.SQRT1_2
            const x = (r[k] - l[k] + down + up) / 2,
              y = (d[k] - t[k] + down - up) / 2
            xx += x * x
            yy += y * y
            xy += x * y
            if (radius < 1) fine += Math.abs(x) + Math.abs(y)
            else coarse += Math.abs(x) + Math.abs(y)
          }
        }
    for (let k = 0; k < 3; k++) colour[k] /= Math.max(1, n)
    const confidence = Math.hypot(xx - yy, 2 * xy) / (xx + yy + n * noise * noise * 6 + 1e-8)
    const angle = Math.atan2(-2 * xy, yy - xx) / 2
    const contrast = (fine + coarse) / Math.max(1, n)
    return {
      ...p,
      colour,
      angle,
      confidence,
      contrast,
      texture: 0,
      tone: n ? weight(colour) : 0,
      inward: frame.point(u - nu, v - nv),
      side: nu || 2 * nv,
      scale: 3 + (10 * coarse) / (fine + coarse + Math.max(1, n) * noise),
      dx: Math.cos(angle),
      dy: Math.sin(angle),
    }
  }
  const arrivals: ReturnType<typeof arrival>[] = []
  for (const side of [-1, 1]) {
    for (let u = -a + 0.5; u < a; u += 1) arrivals.push(arrival(u, b * side, 0, side))
    for (let v = -b + 0.5; v < b; v += 1) arrivals.push(arrival(a * side, v, side, 0))
  }
  const highContrast = percentile(
    arrivals.map((q) => q.contrast),
    0.95,
  )
  const lowContrast = Math.max(
    noise * 3,
    percentile(
      arrivals.map((q) => q.contrast),
      0.08,
    ),
  )
  let gx = 0,
    gy = 0
  for (const q of arrivals) {
    q.texture = unit((q.contrast - lowContrast) / Math.max(noise * 4, highContrast - lowContrast))
    gx += q.confidence * Math.cos(2 * q.angle)
    gy += q.confidence * Math.sin(2 * q.angle)
  }
  const axis = Math.hypot(gx, gy) > 0.01 ? Math.atan2(gy, gx) / 2 : (mask.angle * Math.PI) / 180
  // The prediction is a second, explicitly selected source of evidence.
  // Never use it to calibrate the paper, observe an arrival or allow overlap.
  const reconstructed = prediction ? toneField(prediction, frame, weight) : () => undefined
  function interior(p: Point) {
    const tone = reconstructed(p.x, p.y)
    if (tone === undefined) return
    let xx = 0,
      yy = 0,
      xy = 0
    for (const d of [0.8, 2, 4]) {
      const dx = (reconstructed(p.x + d, p.y) ?? tone) - (reconstructed(p.x - d, p.y) ?? tone)
      const dy = (reconstructed(p.x, p.y + d) ?? tone) - (reconstructed(p.x, p.y - d) ?? tone)
      xx += dx * dx
      yy += dy * dy
      xy += dx * dy
    }
    const angle = Math.atan2(-2 * xy, yy - xx) / 2
    const confidence = Math.hypot(xx - yy, 2 * xy) / (xx + yy + 0.006)
    return { tone, angle, confidence, texture: unit(Math.sqrt(xx + yy)) }
  }
  // Project each boundary observation preferentially along its gesture.
  // Doubled angles allow opposite tangents to reinforce each other.
  function predict(p: Point) {
    let mass = 0,
      tone = 0,
      texture = 0,
      scale = 0,
      tx = 0,
      ty = 0
    for (const q of arrivals) {
      const x = p.x - q.x,
        y = p.y - q.y
      const lateral = x * q.dy - y * q.dx
      const d = 24 + x * x + y * y + 8 * q.confidence * lateral * lateral
      const w = 1 / (d * d)
      mass += w
      tone += w * q.tone
      texture += w * q.texture
      scale += w * q.scale
      tx += w * q.confidence * (q.dx * q.dx - q.dy * q.dy)
      ty += w * q.confidence * 2 * q.dx * q.dy
    }
    const fill = interior(p)
    const blend = fill
      ? 0.8 * unit(Math.min(a - Math.abs(frame.along(p.x, p.y)), b - Math.abs(frame.across(p.x, p.y))) / 4)
      : 0
    if (fill) {
      tone = tone * (1 - blend) + fill.tone * mass * blend
      texture = texture * (1 - blend) + fill.texture * mass * blend
      tx = tx * (1 - blend) + fill.confidence * Math.cos(2 * fill.angle) * mass * blend
      ty = ty * (1 - blend) + fill.confidence * Math.sin(2 * fill.angle) * mass * blend
    }
    return {
      tone: tone / mass,
      texture: texture / mass,
      scale: scale / mass,
      confidence: Math.hypot(tx, ty) / mass,
      angle: Math.atan2(ty / mass + 0.14 * Math.sin(2 * axis), tx / mass + 0.14 * Math.cos(2 * axis)) / 2,
    }
  }
  const cols = Math.ceil(a),
    rows = Math.ceil(b)
  const grid = Array.from({ length: (cols + 1) * (rows + 1) }, (_, i) =>
    predict(
      frame.point(a * ((2 * (i % (cols + 1))) / cols - 1), b * ((2 * Math.floor(i / (cols + 1))) / rows - 1)),
    ),
  )
  function at({ x, y }: Point) {
    const i = Math.round(unit((frame.along(x, y) / a + 1) / 2) * cols)
    const j = Math.round(unit((frame.across(x, y) / b + 1) / 2) * rows)
    return grid[j * (cols + 1) + i]
  }
  function pigment(p: Point) {
    const rgb = sample(p.x, p.y)
    return rgb ? weight(rgb) : 0
  }
  // Orient the unsigned tensor axes into the reserve. In a flat wash borrow
  // direction from nearby edges rather than the angle of the tape.
  const entries = arrivals
    .map((q) => {
      const f = at(q)
      const blend = q.confidence
      const theta =
        Math.atan2(
          blend * Math.sin(2 * q.angle) + (1 - blend) * Math.sin(2 * f.angle),
          blend * Math.cos(2 * q.angle) + (1 - blend) * Math.cos(2 * f.angle),
        ) / 2
      const across = (q.inward.x - q.x) * Math.cos(theta) + (q.inward.y - q.y) * Math.sin(theta)
      const sign = across < 0 ? -1 : 1
      return {
        ...q,
        dx: sign * Math.cos(theta),
        dy: sign * Math.sin(theta),
        rgb: normalize(q.colour),
        entry: Math.abs(across),
      }
    })
    .filter((q) => q.entry > 0.22 && q.tone > 0.055)

  // A partner must lie ahead of both incoming tangents. Use colour and
  // transverse error to disambiguate neighbouring gestures, including those
  // arriving from an adjacent edge. Unsupported ends can fade out alone.
  const gestures = entries.map((start) => {
    let end: typeof start | undefined
    let best = 0.82
    for (const q of entries) {
      if (q.side === start.side) continue
      const x = q.x - start.x,
        y = q.y - start.y,
        d = Math.hypot(x, y)
      if (d < 6) continue
      const forward = (x * start.dx + y * start.dy) / d,
        back = -(x * q.dx + y * q.dy) / d
      if (forward < 0.7 || back < 0.5) continue
      const colour = norm(q.rgb.map((v, k) => v - start.rgb[k]) as Colour) / 100
      const middle = prediction ? at({ x: start.x + x / 2, y: start.y + y / 2 }) : undefined
      const deviation = middle
        ? Math.abs(middle.tone - (q.tone + start.tone) / 2) * 0.45 +
          middle.confidence * Math.abs(Math.sin(middle.angle - Math.atan2(y, x))) * 0.35
        : 0
      const cost =
        deviation +
        (1 - forward) * 2.5 +
        (1 - back) * 1.5 +
        colour * 0.68 +
        0.12 * Math.abs(q.texture - start.texture)
      if (cost < best) {
        best = cost
        end = q
      }
    }
    return { start, end, confidence: 1 - best }
  })
  // Follow the closest tonal continuation through the interior. The envelope
  // vanishes with zero slope at both banks so observed tangents stay intact.
  function follow(p: Point, t: number, start: (typeof entries)[number], end: (typeof entries)[number]) {
    if (!prediction) return p
    const x = end.x - start.x,
      y = end.y - start.y,
      d = Math.hypot(x, y)
    const radius = Math.min(12, d * 0.14)
    const target = start.tone * (1 - t) + end.tone * t
    let sum = 0,
      moment = 0
    for (let i = -6; i <= 6; i++) {
      const delta = (radius * i) / 6
      const value = reconstructed(p.x - (delta * y) / d, p.y + (delta * x) / d)
      if (value === undefined) continue
      const w = Math.exp(-Math.abs(target - value) * 10 - (i * i) / 36)
      sum += w
      moment += delta * w
    }
    const shift = sum ? (moment / sum) * 16 * t * t * (1 - t) * (1 - t) : 0
    return { x: p.x - (shift * y) / d, y: p.y + (shift * x) / d }
  }
  return {
    mask,
    frame,
    at,
    axis,
    arrivals,
    gestures,
    pigment,
    normalize,
    grid,
    cols,
    rows,
    follow,
    reconstructed,
    prediction,
  }
}

// Smooth at paper scale so pixel noise cannot steer the pen. Blur the support
// separately to exclude pixels outside the rotated opening at its edges.
function toneField(image: Scan, frame: ReturnType<typeof stripFrame>, weight: (rgb: Colour) => number) {
  const cols = 211,
    rows = 298
  const values = new Float32Array(cols * rows),
    support = new Float32Array(cols * rows)
  const { width, height, data } = image
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      if (!frame.contains(x, y)) continue
      const n =
        4 *
        (Math.min(height - 1, Math.floor((y * height) / 297)) * width +
          Math.min(width - 1, Math.floor((x * width) / 210)))
      values[y * cols + x] = weight([255 - data[n], 255 - data[n + 1], 255 - data[n + 2]])
      support[y * cols + x] = 1
    }
  const kernel = Array.from({ length: 6 }, (_, d) => Math.exp((-d * d) / 5))
  for (const field of [values, support]) {
    for (const stride of [1, cols]) {
      const source = field.slice()
      for (let i = 0; i < field.length; i++) {
        const pos = stride === 1 ? i % cols : Math.floor(i / cols)
        const limit = stride === 1 ? cols : rows
        for (let d = 1; d < kernel.length; d++) {
          if (pos >= d) field[i] += source[i - d * stride] * kernel[d]
          if (pos + d < limit) field[i] += source[i + d * stride] * kernel[d]
        }
      }
    }
  }
  return (x: number, y: number) => {
    if (!frame.contains(x, y) || x < 0 || y < 0 || x > 210 || y > 297) return
    const i = Math.min(209, Math.floor(x)),
      j = Math.min(296, Math.floor(y)),
      k = j * cols + i
    const u = x - i,
      v = y - j
    const sample = (a: Float32Array) =>
      (1 - v) * ((1 - u) * a[k] + u * a[k + 1]) + v * ((1 - u) * a[k + cols] + u * a[k + cols + 1])
    const mass = sample(support)
    return mass ? sample(values) / mass : undefined
  }
}
