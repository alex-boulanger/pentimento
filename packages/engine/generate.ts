import { preparePlot, route } from './plot'
import { interventionGrid, sampleGrid, threshold } from './spatial'
import { crowding, emitStrand, fitStrand } from './tension'
import { counterweight, membranes } from './forms'
import { echoWriter } from './echoes'
import { sedimentation } from './sedimentation'
import { loom } from './screens'
import { moire } from './moire'
import { composition, registry, type Composition } from '@pentimento/composition'
import { drawingLength, streamlines, vectorField, type Path, type Point } from './geometry'

export interface Analysis {
  width: number
  height: number
  tangent: Float32Array
  features: Float32Array
}

const tau = Math.PI * 2
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const move = (p: Point, angle: number, length: number) =>
  ({ x: p.x + length * Math.cos(angle), y: p.y + length * Math.sin(angle) })
const direction = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)

// Mulberry32. Each proposal starts a fresh sequence.
function randomSource(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ seed >>> 15, seed | 1)
    x ^= x + Math.imul(x ^ x >>> 7, x | 61)
    return ((x ^ x >>> 14) >>> 0) / 4294967296
  }
}

// Principal axis of pigment mass. Faint paper texture has little weight.
function pigmentAxis(features: Float32Array) {
  let mass = 0, x = 0, y = 0, xx = 0, yy = 0, xy = 0
  for (let i = 0; i < 420 * 594; i++) {
    const w = features[i] ** 2
    const u = i % 420, v = Math.floor(i / 420)
    mass += w
    x += w * u
    y += w * v
    xx += w * u * u
    yy += w * v * v
    xy += w * u * v
  }
  if (!mass) return 0
  return 0.5 * Math.atan2(2 * (xy - x * y / mass), xx - yy - (x * x - y * y) / mass)
}

function context(analysis: Analysis, config: Composition) {
  const { paper, take } = config
  const { width, height, margin } = paper
  const { features } = analysis
  const size = 420 * 594
  const regions: Path[] = []
  if (features.length < size * 2) throw Error('Missing pigment data')
  for (let i = size * 2; i < features.length;) {
    const n = features[i++]
    if (!Number.isInteger(n) || n < 3 || i + n * 2 > features.length) throw Error('Invalid contour')
    regions.push(Array.from({ length: n }, () => ({ x: features[i++], y: features[i++] })))
  }
  const tangent = vectorField(analysis.tangent, analysis.width, analysis.height, paper)
  const random = randomSource(take)
  const pick = <T>(arr: T[]) => arr[Math.floor(random() * arr.length)]
  const inside = (p: Point) => p.x >= margin && p.x <= width - margin &&
    p.y >= margin && p.y <= height - margin
  const spatial = config.spatialEnabled && registry[config.generator.type].supportsSpatial
  const grid = spatial ? interventionGrid(features, config) : undefined
  const activity = (p: Point) => grid ? sampleGrid(grid, p) : 1
  const paths: Path[] = []
  // Split at the margin instead of connecting separated pieces across the page.
  function emit(points: Path, cutoff = 0) {
    let path: Path = []
    for (const p of points) {
      if (!inside(p) || (cutoff > 0 && activity(p) < cutoff)) {
        if (path.length > 1) paths.push(path)
        path = []
      } else if (!path.length || dist(p, path[path.length - 1]) > 0.001) path.push(p)
    }
    if (path.length > 1) paths.push(path)
  }
  // Sample along edges, including long straight segments with vertices outside the margin.
  const anchor = () => {
    const contour = pick(regions)
    const i = Math.floor(random() * contour.length)
    const a = contour[i]
    const b = contour[(i + 1) % contour.length]
    const t = random()
    return {
      x: Math.max(margin, Math.min(width - margin, a.x + t * (b.x - a.x))),
      y: Math.max(margin, Math.min(height - margin, a.y + t * (b.y - a.y))),
    }
  }
  return { ...config, spatial, activity, axis: () => pigmentAxis(features), regions, tangent, random, pick, inside, paths, emit, anchor,
    pigment: (p: Point) => sampleGrid(features, p), distance: (p: Point) => sampleGrid(features, p, size) }
}

export type Context = ReturnType<typeof context>
export type Params<T> = Extract<Composition['generator'], {type: T}>['params']

function tension(c: Context, { strands, spread, adherence, separation }: Params<'tension'>) {
  const anchors: Path = []
  for (let i = 0; i < 160 && anchors.length < 3 + Math.round(4 * c.density); i++) {
    const candidate = move(c.anchor(), c.random() * tau, (1 - c.influence) * 32 * c.random())
    if (c.inside(candidate) && anchors.every(a => dist(a, candidate) > 24 * c.scale)) anchors.push(candidate)
  }
  const bundles: Path[][] = []
  const spans: [Point, Point][] = []
  const width = spread * c.scale
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i]
    const previous = anchors.slice(0, i)
    const preferred = c.pick(previous)
    let b = preferred, best = -Infinity
    for (const q of previous) {
      let score = 0
      if (c.spatial) {
        for (let k = 1; k < 16; k++) {
          score += c.activity({ x: a.x + (q.x-a.x)*k/16, y: a.y + (q.y-a.y)*k/16 })
        }
        score /= 15
      } else if (q === preferred) score = 0.2
      if (separation) score -= separation * crowding(a, q, spans, width)
      if (score > best) { best = score; b = q }
    }
    spans.push([a, b])
    const normal = direction(a, b) + Math.PI / 2
    const twist = (c.random() - 0.5) * c.variation * 3
    // A negative end width reverses the strand order and creates a dark knot.
    // Blend toward an ordered, gently tapered fan as separation increases.
    const taper = 0.62 + 0.24 * Math.min(1, Math.abs(twist))
    const endWidth = twist * (1 - separation) + taper * separation
    const endAngle = normal + twist * (1 - 0.75 * separation)
    for (let j = 0; j < strands; j++) {
      const d = (j / (strands - 1) - 0.5) * spread * c.scale
      const start = move(a, normal, d)
      const end = move(b, endAngle, d * endWidth)
      const strand = fitStrand(c, start, end, adherence)
      if (c.spatial) emitStrand(c, strand, threshold(j + i * strands))
      else c.emit(strand)
    }
    bundles.push(c.paths.splice(0).filter(p => drawingLength([p]) >= 5))
  }
  const total = bundles.flat()
  const fraction = Math.min(1, c.maxStrokes / total.length, c.maxDrawingLength / drawingLength(total))
  for (const bundle of bundles) {
    if (!bundle.length) continue
    const n = Math.max(1, Math.floor(bundle.length * fraction))
    const fan = Array.from({ length: n }, (_, j) => bundle[Math.floor((j + 0.5) * bundle.length / n)])
    c.paths.push(...route(fan, true))
  }
}

function resonance(c: Context, { spacing, distortion, separation }: Params<'resonance'>) {
  const washes = c.regions.slice(0, 7).map(contour => {
    const center = contour.reduce((a, p) => ({
      x: a.x + p.x / contour.length, y: a.y + p.y / contour.length,
    }), { x: 0, y: 0 })
    const phase = c.random() * tau
    const radius = contour.reduce((sum, p) => sum + dist(p, center), 0) / contour.length
    const ring: Path = []
    const excluded: boolean[] = []
    contour.forEach((p, i) => {
      const q = contour[(i + 1) % contour.length]
      const count = Math.ceil(dist(p, q))
      // Vision samples pixel centers 0.25 mm from the scan boundary.
      // Keep these synthetic closure edges masked even after radial distortion.
      const border = Math.max(p.x, q.x) <= 0.251 || Math.max(p.y, q.y) <= 0.251 ||
        Math.min(p.x, q.x) >= c.paper.width - 0.251 || Math.min(p.y, q.y) >= c.paper.height - 0.251
      for (let j = 0; j < count; j++) {
        excluded.push(border)
        ring.push(move(p, direction(p, q), dist(p, q) * j / count))
      }
    })
    return { center, radius, ring, phase, excluded, paths: [] as Path[] }
  })
  const write = echoWriter(c, separation, spacing * c.scale)
  // Reserve the closest echoes of every wash before expanding farther out.
  for (let i = 0; i < Math.round(6 * c.density); i++) {
    const n = 1 + i + 3 * Math.floor(i / 3)
    for (const { center, radius, ring, phase, excluded, paths } of washes) {
      const path = ring.map(p => {
        const angle = direction(center, p)
        const wave = Math.sin(3 * angle + phase + n * c.variation * 0.16)
        const r = radius + (dist(center, p) - radius) * c.influence
        return move(center, angle, r + n * spacing * c.scale * (1 + distortion * wave))
      })
      write(path, excluded)
      paths.push(...c.paths.splice(0))
    }
  }
  for (const wash of washes) c.paths.push(...wash.paths)
}

export function generate(analysis: Analysis, input: Composition): Path[] {
  const config = composition.parse(input)
  const c = context(analysis, config)
  const g = config.generator
  if (g.type === 'streamlines') {
    return preparePlot(streamlines(c.tangent, c.paper, {
      spacing: Math.max(1, g.params.spacing / c.density),
      maxLength: g.params.maxLength * c.scale,
      // Sobel reports change per pixel. The same millimetre spans four
      // times as many samples at production resolution as at preview.
      threshold: g.params.threshold * (1.7 - c.influence) / Math.max(1, analysis.height / 768),
    }, () => c.random() * c.variation), config)
  }
  if (!c.regions.length) return []
  switch (g.type) {
    case 'counterweight': counterweight(c, g.params); break
    case 'moire': moire(c, g.params); break
    case 'loom': loom(c, g.params); break
    case 'tension': tension(c, g.params); break
    case 'sedimentation': sedimentation(c, g.params); break
    case 'resonance': resonance(c, g.params); break
    case 'membranes': membranes(c, g.params); break
  }
  return preparePlot(c.paths, config)
}
