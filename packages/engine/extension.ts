import { drawingLength, type Path, type Point } from './geometry'
import { machineJob, type PlotJob } from './drawbot'
import { sutureSettings, type SutureOptions } from './suture'
import type { ExtensionAnalysis } from './extensionAnalysis'

export const brushDefaults = {
  Imprint: { presence: 0.8, fragmentation: 0.55, texture: 0.65 },
  Hatching: { density: 0.7, contrast: 0.65, influence: 0.75 },
  Undercurrent: { flow: 0.6, curvature: 0.55, persistence: 0.85 },
}
export type Brush = keyof typeof brushDefaults
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y)
const advance = (p: Point, angle: number, d: number) => ({
  x: p.x + d * Math.cos(angle),
  y: p.y + d * Math.sin(angle),
})
const { paper, pen, maxStrokes, maxDrawingLength } = sutureSettings
const onPage = ({ x, y }: Point) =>
  x >= paper.margin &&
  x <= paper.width - paper.margin &&
  y >= paper.margin &&
  y <= paper.height - paper.margin

export function placementWeight(brush: Brush, f: { tone: number; texture: number }) {
  const strength = brush === 'Imprint' ? f.tone * (0.32 + 0.85 * f.texture) : f.tone
  return strength < 0.035 ? 0 : strength * strength
}

export function drawExtension(
  analysis: ExtensionAnalysis,
  brush: Brush,
  allowance: number,
  take: number,
  controls = brushDefaults,
  starts?: Point[],
  spines?: Path[],
  variation = 0.12,
): PlotJob | undefined {
  const { frame, mask, at } = analysis
  const { length, width } = mask
  const inset = allowance + pen.width / 2 + 0.001
  if (!Number.isFinite(allowance) || allowance < 0) throw Error('Invalid clearance.')
  if (Math.min(length, width) <= 2 * inset) return

  const safe = (p: Point) => onPage(p) && frame.contains(p.x, p.y, inset)
  const paths: Path[] = []
  let ink = 0
  function emit(line: Path) {
    const cost = drawingLength([line]) + line.length * 0.0015
    if (cost < 5 || paths.length >= maxStrokes || ink + cost > maxDrawingLength) return false
    paths.push(line)
    ink += cost
    return true
  }
  // Rank real boundary entries once. A take never chooses a different
  // endpoint, order, path length or gap in the drawing.
  const guides = analysis.gestures
    .map((g) => ({
      ...g,
      score: placementWeight(brush, g.start) * (0.4 + g.confidence) * (0.5 + 0.5 * g.start.entry),
    }))
    .sort((a, b) => b.score - a.score)
  const occupied = new Map<number, Point[]>()
  function nearby(p: Point, gap: number) {
    const x = Math.floor(p.x / 8),
      y = Math.floor(p.y / 8)
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++)
        if (occupied.get(i * 100 + j)?.some((q) => distance(p, q) < gap)) return true
    return false
  }
  function mark(line: Path) {
    for (const p of line) {
      const key = Math.floor(p.x / 8) * 100 + Math.floor(p.y / 8)
      const bucket = occupied.get(key)
      if (bucket) bucket.push(p)
      else occupied.set(key, [p])
    }
  }
  const imprint = brush === 'Imprint',
    hatch = brush === 'Hatching'
  const { presence, fragmentation, texture } = controls.Imprint
  const { density, contrast, influence } = controls.Hatching
  const { flow, curvature, persistence } = controls.Undercurrent
  for (const { start, end, score, confidence } of guides) {
    if (paths.length >= maxStrokes) break
    if (score < (imprint ? 0.08 * (1 - presence) + 0.012 : hatch ? 0.012 : 0.065 * (1 - flow))) continue
    const gap = imprint
      ? Math.min(7.5, (5.5 - 3 * presence) / (0.25 + start.texture + 0.25 * start.tone))
      : hatch
        ? Math.min(6, (1.65 - density) / Math.max(0.14, start.tone ** (contrast * 2.7)))
        : 6 - 4 * flow
    if (nearby(start, gap)) continue
    const span = end ? distance(start, end) : Math.min(width, length) * 0.45
    const reach = end ? 1 : 0.45 + start.tone * 0.55
    const run = span * reach * (imprint || hatch ? 1 : Math.min(1, persistence * 1.25))
    const count = Math.ceil(run / 0.65)
    const bend = imprint ? 1 : hatch ? influence : curvature * 1.6
    const line: Path = []
    let free: Point = start
    let theta = Math.atan2(start.dy, start.dx)
    for (let i = 1; i <= count; i++) {
      const t = ((i / count) * run) / span,
        s = 1 - t
      let p: Point
      if (end) {
        // Hermite interpolation with measured endpoint derivatives. The
        // controls blend toward the chord for low-confidence matches.
        const h = span * bend * (0.6 + 0.4 * confidence) * s * t
        const base = t * t * (3 - 2 * t)
        p = {
          x: start.x + (end.x - start.x) * base + h * (s * start.dx + t * end.dx),
          y: start.y + (end.y - start.y) * base + h * (s * start.dy + t * end.dy),
        }
        p = analysis.follow(p, t, start, end)
      } else {
        const delta = at(free).angle - theta
        theta += (0.1 * bend * Math.atan2(Math.sin(2 * delta), Math.cos(2 * delta))) / 2
        free = advance(free, theta, run / count)
        p = free
      }
      if (!safe(p)) {
        if (line.length) break
        continue
      }
      if (nearby(p, gap * 0.82)) break
      if (!end && at(p).tone < 0.055) break
      line.push(p)
    }
    if (
      line.length < 2 ||
      drawingLength([line]) < (imprint ? 6 : hatch ? 8 : Math.min(22, Math.min(width, length) * 0.5))
    )
      continue
    const before = paths.length
    if (imprint) {
      // Repeat the measured brush width along one continuous spine. Thin
      // and fragment whole groups as the incoming pigment fades.
      let first = 0
      while (first < line.length - 1) {
        const f = at(line[first])
        const size =
          (5 + f.scale) * (1.55 - fragmentation) * (1 - 0.45 * f.texture) * (0.85 + 0.55 * start.confidence)
        const last = Math.min(line.length - 1, first + Math.ceil(size / 0.65))
        const strands = 1 + Math.floor(presence * (1 + 5 * f.texture) * Math.sqrt(f.tone))
        if (f.tone > 0.12 && (first === 0 || f.tone + f.texture > 0.42)) {
          for (let k = 0; k < strands; k++) {
            const offset = (k - (strands - 1) / 2) * (0.55 + f.scale * 0.023)
            const segment: Path = []
            const trim = Math.floor(Math.abs(offset) * (1 + texture * 2) + k * start.confidence)
            for (let j = first; j <= last - trim; j++) {
              const a = line[Math.max(0, j - 1)],
                b = line[Math.min(line.length - 1, j + 1)]
              const angle = Math.atan2(b.y - a.y, b.x - a.x)
              const fraction = (j - first) / (last - first)
              const taper = 1 + texture * 0.45 * Math.sin(Math.PI * fraction)
              const tooth = f.texture * texture * 0.25 * Math.sin((j - first) * 1.6 + k)
              const q = advance(line[j], angle + Math.PI / 2, offset * taper + tooth)
              if (safe(q)) segment.push(q)
              else if (segment.length) break
            }
            if (k === strands - 1 && strands > 2 && segment.length > 2 && f.texture > 0.45) {
              const tip = segment.at(-1)!,
                prev = segment.at(-2)!
              const heel = advance(
                tip,
                Math.atan2(tip.y - prev.y, tip.x - prev.x) - Math.PI / 2,
                0.5 * strands,
              )
              if (safe(heel)) segment.push(heel)
            }
            emit(segment)
          }
        }
        first = last + Math.ceil((1 + fragmentation * 6) * (1.25 - f.tone))
      }
    } else if (hatch) {
      // Stagger gaps according to the incoming colour and brush scale.
      let first = 0
      while (first < line.length - 1) {
        const f = at(line[first])
        const rhythm = 0.65 + 0.7 * start.confidence + 0.35 * f.texture
        const last = first + Math.ceil(((6 + f.scale * (0.6 + f.tone)) * rhythm) / 0.65)
        if (f.tone > 0.08) emit(line.slice(first, last))
        first = last + Math.ceil(1 + (1 - f.tone) * 6)
      }
    } else emit(line)
    if (paths.length > before) {
      mark(line)
      starts?.push(line[0])
      spines?.push(line)
    }
  }
  return paths.length
    ? varyDrawing(analysis, machineJob(paths, sutureSettings, true, false), allowance, take, variation)
    : undefined
}

// Finish the chosen paths without changing their order, endpoints or initial
// tangents. Variation cannot consume the budget for a structural stroke.
export function varyDrawing(
  analysis: ExtensionAnalysis,
  job: PlotJob | undefined,
  allowance: number,
  take: number,
  variation: number,
) {
  if (!job || variation === 0) return job
  const inset = allowance + pen.width / 2 + 0.001
  const paths = job.paths.map((line, k) =>
    line.map((p, i) => {
      if (i < 2 || i >= line.length - 2) return p
      const prev = line[i - 1],
        next = line[i + 1]
      const angle = Math.atan2(next.y - prev.y, next.x - prev.x)
      const phase = take * 2.4 + k * 0.7
      const shift =
        variation * 0.65 * Math.sin(i * 0.29 + phase) * Math.sin((Math.PI * i) / (line.length - 1)) ** 2
      const q = advance(p, angle + Math.PI / 2, shift)
      return onPage(q) && analysis.frame.contains(q.x, q.y, inset) ? q : p
    }),
  )
  const cost = drawingLength(paths) + paths.reduce((sum, line) => sum + line.length * 0.0015, 0)
  return cost > maxDrawingLength ? job : machineJob(paths, sutureSettings, false, false)
}

// Extend only tangent-supported open endpoints. Keep the approved rounded
// segments so routing cannot silently authorize an unrelated crossing.
export function overlapJob(
  analysis: ExtensionAnalysis,
  job: PlotJob | undefined,
  allowance: number,
  overlap: number,
  _take: number,
) {
  if (!Number.isFinite(overlap) || overlap < 0 || overlap > 8 || !Number.isFinite(allowance) || allowance < 0)
    throw Error('Invalid overlap or clearance.')
  if (!job) return
  const { frame, mask, pigment, at } = analysis
  const inset = allowance + pen.width / 2
  const inside = (p: Point) => frame.contains(p.x, p.y, inset)
  if (job.paths.some((line) => !line.every(inside))) throw Error('Invalid base drawing.')
  if (overlap <= pen.width / 2 + 0.002) return job

  const candidates = []
  for (const line of job.paths) {
    if (distance(line[0], line.at(-1)!) < 0.1) continue
    for (const start of [true, false]) {
      const p = start ? line[0] : line.at(-1)!
      const q = start ? line[1] : line.at(-2)!
      const angle = Math.atan2(p.y - q.y, p.x - q.x)
      const f = at(p)
      const alignment = Math.abs(Math.cos(angle - f.angle))
      if (alignment < 0.65) continue
      let d = 0
      while (d < inset * 2 + 1.5) {
        const point = advance(p, angle, d)
        if (!frame.contains(point.x, point.y)) break
        d += 0.1
      }
      if (d >= inset * 2 + 1.5) continue
      const depth = (overlap - pen.width / 2 - 0.002) * (0.45 + f.tone * 0.55)
      const end = advance(p, angle, d - 0.1 + depth)
      end.x = +end.x.toFixed(3)
      end.y = +end.y.toFixed(3)
      if (!onPage(end) || frame.contains(end.x, end.y)) continue
      const support = Math.min(pigment(end), pigment(advance(p, angle, d + 0.4)))
      if (support < 0.2) continue
      candidates.push({ line, p, end, start, score: support * alignment * (0.65 + f.texture) })
    }
  }
  const tails = new Map<Path, Path>()
  let remaining = maxDrawingLength - job.ink
  for (const { line, p, end, start } of candidates.sort((a, b) => b.score - a.score)) {
    if (tails.size >= Math.min(8, Math.ceil(job.paths.length * 0.15))) break
    if (tails.has(line) || distance(p, end) > remaining) continue
    tails.set(line, start ? [end, ...line] : [...line, end])
    remaining -= distance(p, end)
  }
  if (!tails.size) return job
  const result = machineJob(
    job.paths.map((line) => tails.get(line) ?? line),
    sutureSettings,
    true,
    false,
  )
  const allowed = new Set([...tails.values()].flatMap((line) => [line[0], line.at(-1)!]))
  for (const line of result.paths)
    for (let i = 0; i < line.length; i++) {
      const p = line[i]
      if (inside(p)) continue
      const u = Math.max(0, Math.abs(frame.along(p.x, p.y)) - mask.length / 2)
      const v = Math.max(0, Math.abs(frame.across(p.x, p.y)) - mask.width / 2)
      if (
        (i !== 0 && i !== line.length - 1) ||
        Math.hypot(u, v) + pen.width / 2 > overlap ||
        !Array.from(allowed).some((q) => distance(p, q) === 0)
      )
        throw Error('Unapproved overlap.')
    }
  return result
}

export function brushStudy(
  analysis: ExtensionAnalysis,
  brush: Brush,
  allowance: number,
  take: number,
  controls = brushDefaults,
  variation = 0.12,
) {
  const starts: Point[] = []
  const spines: Path[] = []
  const job = drawExtension(analysis, brush, allowance, take, controls, starts, spines, variation)
  return { job, starts, brush, spines }
}

// A suture joins two visible marks. Rank reciprocal matches first, then
// reserve a corridor around each accepted family for the whole crossing.
export function sutureGestures(analysis: ExtensionAnalysis, options: SutureOptions) {
  const { frame, gestures, mask } = analysis
  const { allowance, continuity, tension, density, bundle, threshold } = options
  const inset = allowance + pen.width / 2 + 0.001
  const paths: Path[] = [],
    marks: Point[] = [],
    spines: Path[] = []
  let ink = 0
  const partners = new Map(gestures.map((g) => [g.start, g.end]))
  const candidates = gestures
    .flatMap(({ start, end, confidence }) => {
      if (!end || Math.min(start.tone, end.tone) * 100 < threshold) return []
      const span = distance(start, end)
      if (span < Math.max(7, Math.min(mask.width, mask.length) * 0.32)) return []
      const back = partners.get(end)
      const reciprocal = back ? 1 / (1 + distance(back, start) / 5) : 0
      const weight = Math.sqrt(start.tone * end.tone) * (0.4 + start.texture + end.texture)
      const score = weight * (confidence + reciprocal * 0.4) * Math.sqrt(span)
      return [{ start, end, confidence, span, score }]
    })
    .sort((a, b) => b.score - a.score)
  const radius = bundle + 2 + 7 * (1 - continuity)
  const occupied = new Map<number, Point[]>()
  function blocked(p: Point) {
    const x = Math.floor(p.x / radius),
      y = Math.floor(p.y / radius)
    for (let i = x - 1; i <= x + 1; i++)
      for (let j = y - 1; j <= y + 1; j++)
        if (occupied.get(i * 1000 + j)?.some((q) => distance(p, q) < radius)) return true
    return false
  }
  for (const { start, end, confidence, span, score } of candidates) {
    if (score < candidates[0].score * 0.22 * (1 - continuity) || paths.length >= maxStrokes) break
    if (blocked(start) || blocked(end)) continue
    const steps = Math.ceil(span / 0.55)
    const guide: Path = []
    const handle = span * Math.min(1.35, tension * (0.6 + 0.6 * confidence))
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        s = 1 - t,
        base = t * t * (3 - 2 * t),
        h = handle * s * t
      guide.push(
        analysis.follow(
          {
            x: start.x + (end.x - start.x) * base + h * (s * start.dx + t * end.dx),
            y: start.y + (end.y - start.y) * base + h * (s * start.dy + t * end.dy),
          },
          t,
          start,
          end,
        ),
      )
    }
    if (guide.some(blocked)) continue
    const count = Math.min(density, 1 + Math.floor(bundle / 0.65))
    const family: Path[] = []
    for (let strand = 0; strand < count; strand++) {
      const line: Path = []
      const offset = count === 1 ? 0 : (strand / (count - 1) - 0.5) * bundle
      for (let i = 0; i < guide.length; i++) {
        const a = guide[Math.max(0, i - 1)],
          b = guide[Math.min(steps, i + 1)]
        const angle = Math.atan2(b.y - a.y, b.x - a.x)
        const t = i / steps
        // Fan out where the continuing wash is broad and contract at its tip.
        const breadth = 0.55 + 0.45 * ((1 - t) * start.tone + t * end.tone) + 0.4 * Math.sin(Math.PI * t)
        const p = advance(guide[i], angle + Math.PI / 2, offset * breadth)
        if (onPage(p) && frame.contains(p.x, p.y, inset)) line.push(p)
        else if (line.length) break
      }
      if (
        line.length >= 2 &&
        distance(line[0], start) < inset * 3 + bundle + 2 &&
        distance(line.at(-1)!, end) < inset * 3 + bundle + 2 &&
        drawingLength([line]) >= 5
      )
        family.push(line)
    }
    const cost = drawingLength(family) + 0.0015 * (steps + 1) * family.length
    if (!family.length || ink + cost > maxDrawingLength || paths.length + family.length > maxStrokes) continue
    ink += cost
    paths.push(...family)
    spines.push(guide)
    marks.push(start, end)
    for (const p of guide) {
      const key = Math.floor(p.x / radius) * 1000 + Math.floor(p.y / radius)
      const bucket = occupied.get(key)
      if (bucket) bucket.push(p)
      else occupied.set(key, [p])
    }
  }
  return {
    job: paths.length ? machineJob(paths, sutureSettings, true, false) : undefined,
    matched: spines.length,
    marks,
    spines,
    candidates: candidates.length,
  }
}
