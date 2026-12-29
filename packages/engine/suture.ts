import { plotSettings, type PlotSettings } from '@pentimento/composition'
import { drawingLength, type Path, type Point } from './geometry'
import { reserveAxes, type Reserve } from './reserve'
import { machineJob } from './drawbot'

export interface Strip {
  angle: number // clockwise degrees from the horizontal
  offset: number // signed perpendicular distance from the page centre, in mm
  width: number
  length?: number
  shift?: number
}

export interface SutureOptions extends Strip {
  allowance: number
  threshold: number
  tension: number
  continuity: number
  bundle: number
  density: number
}

export const defaultSuture: SutureOptions = {
  angle: -22, offset: 0, width: 25, allowance: 0.5,
  threshold: 26, tension: 1, continuity: 0.65, bundle: 2, density: 2,
}

export const sutureSettings = plotSettings.parse({
  paper: { width: 210, height: 297, margin: 1 }, pen: { width: 0.2 },
})

// u runs along the tape. v runs from the negative bank to the positive bank.
export function reserveStrip(mask: Reserve): Strip {
  const { u,v } = reserveAxes(mask.angle).project(mask.x-105,mask.y-148.5)
  return { angle: mask.angle, width: mask.width, length: mask.length, shift: u, offset: v }
}

export function stripFrame({ angle, width, offset, length = Infinity, shift = 0 }: Strip) {
  if (![angle, width, offset].every(Number.isFinite) || width <= 0 || width > 297 || length <= 0)
    throw Error('Invalid tape strip.')
  const rad = angle * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad)
  const point = (u: number, v: number) => ({
    x: 105 + (u+shift)*cos - (v+offset)*sin, y: 148.5 + (u+shift)*sin + (v+offset)*cos,
  })
  const across = (x: number, y: number) => (y-148.5)*cos - (x-105)*sin - offset
  const along = (x: number,y: number) => (x-105)*cos + (y-148.5)*sin - shift
  const contains = (x: number,y: number,inset = 0) =>
    Math.abs(across(x,y)) <= width/2-inset && Math.abs(along(x,y)) <= length/2-inset
  return { point, across, along, contains, half: width / 2 }
}

type Scan = Pick<ImageData, 'data' | 'width' | 'height'>
type Colour = [number, number, number]
interface Interval { left: number; right: number; colour: Colour }
interface Arrival extends Interval { dl: number; dr: number; confidence: number }
const centre = (p: Interval) => (p.left + p.right) / 2
const span = (p: Interval) => p.right - p.left
const pitch = 0.25

type Normalize = (deficit: Colour) => Colour
function observe(scan: Scan, options: SutureOptions, frame: ReturnType<typeof stripFrame>, normalize?: Normalize) {
  const { width, height, data } = scan
  if (width < 1 || height < 1 || data.length !== width*height*4) throw Error('Invalid scan.')
  // Nearest native pixel, checked by pixel centre before reading. Never blur
  // a hidden pixel into the visible field, even on a diagonal tape edge.
  function sample({ x, y }: Point): Colour | undefined {
    const i = Math.floor(x*width/210), j = Math.floor(y*height/297)
    if (i < 0 || j < 0 || i >= width || j >= height ||
      frame.contains((i+0.5)*210/width, (j+0.5)*297/height)) return
    const n = 4*(j*width+i), alpha = data[n+3]/255
    const deficit = [0,1,2].map(k => alpha*(255-data[n+k])) as Colour
    return normalize ? normalize(deficit) : deficit.map(v=>255-v) as Colour
  }
  // Estimate paper per channel and measure the principal direction of pigment
  // in the visible painting at a fixed physical scale.
  const pixels: { x: number; y: number; rgb: Colour }[] = []
  const hist = [0,1,2].map(() => new Uint32Array(256))
  for (let y = 0.5; y < 297; y++) for (let x = 0.5; x < 210; x++) {
    const rgb = sample({ x, y })
    if (!rgb) continue
    pixels.push({ x, y, rgb })
    rgb.forEach((v,k) => hist[k][Math.round(v)]++)
  }
  const paper = hist.map(channel => {
    let count = 0
    return channel.findIndex(n => (count += n) >= pixels.length * 0.96)
  })
  const pigment = (rgb: Colour) => Math.hypot(...rgb.map((v,k) => v-paper[k])) / Math.sqrt(3)
  let w = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0
  for (const { x, y, rgb } of pixels) {
    const weight = Math.max(0, pigment(rgb) - options.threshold)
    w += weight
    sx += weight*x; sy += weight*y
    xx += weight*x*x; yy += weight*y*y; xy += weight*x*y
  }
  if (w) { xx -= sx*sx/w; yy -= sy*sy/w; xy -= sx*sy/w }
  const axis = 0.5 * Math.atan2(2*xy, xx-yy) - options.angle*Math.PI/180
  const anisotropy = Math.hypot(xx-yy, 2*xy) / Math.max(1, xx+yy)

  function intervals(v: number) {
    const found: Interval[] = []
    let sum = [0,0,0], n = 0
    const end = (options.length ?? 366)/2
    for (let u = -end; u <= end+pitch; u += pitch) {
      let colour = u < end ? sample(frame.point(u,v)) : undefined
      if (colour && options.length) {
        // Average along a bank only. Paper grain creates false short
        // intervals near the pigment threshold on pale washes.
        const total = [...colour]
        let count = 1
        for (const step of [-4,-3,-2,-1,1,2,3,4]) {
          const t = u+step*pitch
          const q = Math.abs(t)<end && sample(frame.point(t,v))
          if (!q) continue
          count++
          q.forEach((value,k) => total[k] += value)
        }
        colour = total.map(v => v/count) as Colour
      }
      if (colour && pigment(colour) >= options.threshold) {
        colour.forEach((value,k) => sum[k] += value)
        n++
      } else if (n) {
        if (n >= 2) found.push({ left: u-n*pitch-pitch/2, right: u-pitch/2,
          colour: sum.map(value => value/n) as Colour })
        n = 0
        sum = [0,0,0]
      }
    }
    return found
  }

  function bank(side: number) {
    const rows = Array.from({ length: 11 }, (_, i) => intervals(side*(frame.half + 0.5 + i/2)))
    const arrivals: Arrival[] = []
    for (const first of rows[0]) {
      const track = [first]
      for (const row of rows.slice(1)) {
        const last = track.at(-1)!
        const near = row.filter(p => Math.abs(centre(p)-centre(last)) <= 1.5 &&
          Math.abs(span(p)-span(last)) <= 2.5)
        if (!near.length) break
        track.push(near.sort((a,b) => Math.abs(centre(a)-centre(last))-Math.abs(centre(b)-centre(last)))[0])
      }
      if (track.length < 5) continue
      function fit(key: 'left' | 'right') {
        const mean = track.reduce((a,p) => a+p[key], 0)/track.length
        const mid = (track.length+1)/4
        let variance = 0, cov = 0
        track.forEach((p,i) => {
          const t = (i+1)/2-mid
          variance += t*t
          cov += t*(p[key]-mean)
        })
        const slope = cov/variance
        const residual = Math.max(...track.map((p,i) => Math.abs(p[key]-mean-slope*((i+1)/2-mid))))
        return { u: mean-mid*slope, slope: side*slope, residual }
      }
      const l = fit('left'), r = fit('right')
      const noise = Math.max(l.residual, r.residual)
      if (noise > 1 || r.u <= l.u || Math.max(Math.abs(l.slope), Math.abs(r.slope)) > 2.5) continue
      arrivals.push({ left: l.u, right: r.u, dl: l.slope, dr: r.slope,
        confidence: (track.length/rows.length)/(1+noise), colour: first.colour })
    }
    return arrivals
  }
  return { a: bank(-1), b: bank(1), axis, anisotropy }
}

type Observation = ReturnType<typeof observe>
type Pair = [Arrival, Arrival]
export type SutureMethod = 'local' | 'global'

function pairBanks({ a, b, axis, anisotropy }: Observation, o: SutureOptions, method: SutureMethod) {
  const skip = 0.25 + 0.65*o.continuity
  function cost(p: Arrival, q: Arrival) {
    const slope = (centre(q)-centre(p))/o.width
    const dp = (p.dl+p.dr)/2, dq = (q.dl+q.dr)/2
    const error = (Math.abs(slope-dp) + Math.abs(slope-dq))/2
    if (Math.abs(slope) > 2.5 || error > 1.6) return Infinity
    const local = error + 0.12*(2-p.confidence-q.confidence)
    if (method === 'local') return local
    const colour = Math.hypot(...p.colour.map((v,k) => v-q.colour[k]))/180
    const width = Math.abs(Math.log(span(p)/span(q)))
    const direction = Math.abs(Math.sin(Math.atan2(1,slope)-axis))
    return local*0.65 + 0.85*colour + 0.35*width + 0.3*direction*anisotropy
  }
  const pairs: Pair[] = []
  if (method === 'local') {
    let start = 0
    for (const p of a) {
      let best = 2*skip, index = -1
      for (let j = start; j < b.length; j++) {
        const score = cost(p,b[j])
        if (score < best) { best = score; index = j }
      }
      if (index >= 0) { pairs.push([p,b[index]]); start = index+1 }
    }
    return pairs
  }
  // Sequence alignment allows either bank to skip a mark without reordering.
  const scores = Array.from({ length: a.length+1 }, () => new Float64Array(b.length+1))
  for (let i = 0; i <= a.length; i++) for (let j = 0; j <= b.length; j++) {
    scores[i][j] = !i || !j ? (i+j)*skip : Math.min(scores[i-1][j]+skip, scores[i][j-1]+skip,
      scores[i-1][j-1]+cost(a[i-1],b[j-1]))
  }
  let i = a.length, j = b.length
  while (i && j) {
    if (scores[i][j] === scores[i-1][j]+skip) i--
    else if (scores[i][j] === scores[i][j-1]+skip) j--
    else pairs.unshift([a[--i], b[--j]])
  }
  return pairs
}

function bridges(pairs: Pair[], o: SutureOptions, settings: PlotSettings) {
  const { paper, pen, maxDrawingLength, maxStrokes } = settings
  const { half, point, contains } = stripFrame(o)
  const limit = half - o.allowance - pen.width/2
  // Leave room for independent X and Y rounding to the nearest micron.
  const extent = limit - 0.001
  const safe = (p: Point) => contains(p.x,p.y,o.allowance+pen.width/2+0.0009) &&
    p.x >= paper.margin && p.y >= paper.margin &&
    p.x <= paper.width-paper.margin && p.y <= paper.height-paper.margin
  const paths: Path[] = []
  const end = (o.length ?? Infinity)/2 - o.allowance - pen.width/2 - 0.001
  if (extent <= 0 || end <= 0) return { paths, matched: 0 }
  const steps = Math.max(24, Math.ceil(extent*4))
  const spacing = Math.max(0.35, 1.5*pen.width)
  let previous: number[] | undefined, ink = 0, matched = 0
  for (const [a,b] of pairs) {
    // A continuous wash cut by the short side has no real flank there.
    // Keep interior strokes without drawing the selection perimeter.
    const narrow = Math.min(span(a),span(b))
    const offsets = narrow < 2 ? [0.5] : [0,1]
    if (narrow >= 2 && o.density > 1) {
      const band = Math.min(o.bundle, (narrow-spacing)/2)
      const n = Math.min(o.density-1, Math.floor(band/spacing))
      for (let k = 1; k <= n; k++) {
        const f = band*k/n/narrow
        offsets.push(f, 1-f)
      }
    }
    // A clipped flank cannot support a bundle even if its offset lines fit.
    const real = offsets.filter(f => f===0.5 || (f<0.5
      ? Math.min(a.left,b.left) > -(o.length ?? Infinity)/2+pitch
      : Math.max(a.right,b.right) < (o.length ?? Infinity)/2-pitch))
    const anchors = real.sort((x,y) => x-y).map(f => ({
      u: a.left + f*span(a), v: b.left + f*span(b),
      start: a.dl + f*(a.dr-a.dl), stop: b.dl + f*(b.dr-b.dl),
    })).filter(({u,v}) => Math.max(Math.abs(u), Math.abs(v)) <= end)
    if (!anchors.length) continue
    // Common transverse samples make order checks valid over entire line
    // segments. If handles fold a family, shorten them together and retry.
    for (const tension of [o.tension, o.tension/2, o.tension/4, 0]) {
      let last = previous
      const family: Path[] = []
      for (const {u,v,start,stop} of anchors) {
        const along = Array.from({length: steps+1}, (_,i) => {
          const t = (half-extent+2*extent*i/steps)/o.width, s = 1-t
          const d = o.width*tension/3
          return u*s*s*s + 3*(u+d*start)*s*s*t + 3*(v-d*stop)*s*t*t + v*t*t*t
        })
        if (last && along.some((x,i) => x-last![i] < spacing-1e-8)) break
        const line = along.map((x,i) => point(x, -extent+2*extent*i/steps))
        if (!line.every(safe) || drawingLength([line]) < 5) break
        family.push(line)
        last = along
      }
      if (family.length !== anchors.length) continue
      const cost = drawingLength(family) + 0.0015*steps*family.length
      if (ink+cost > maxDrawingLength || paths.length+family.length > maxStrokes) break
      paths.push(...family)
      ink += cost
      matched++
      previous = last
      break
    }
  }
  return { paths, matched }
}

export function suture(scan: Scan, options: SutureOptions = defaultSuture, input = sutureSettings, normalize?: Normalize) {
  const settings = plotSettings.parse(input)
  if (!Object.values(options).every(Number.isFinite) || options.allowance < 0 ||
      options.threshold <= 0 || !Number.isInteger(options.density) || options.density < 1 ||
      options.density > 12 || options.bundle < 0 || options.tension < 0 ||
      options.continuity < 0 || options.continuity > 1) throw Error('Invalid Suture settings.')
  const frame = stripFrame(options)
  const observation = observe(scan, options, frame, normalize)
  const limit = frame.half - options.allowance - settings.pen.width/2
  function study(method: SutureMethod) {
    const pairs = pairBanks(observation, options, method)
    const {paths, matched} = bridges(pairs, options, settings)
    const job = paths.length ? machineJob(paths, settings, true, false) : undefined
    // The rectangle is convex. Checking both endpoints proves containment
    // of every straight move after routing and machine quantization.
    if (job?.paths.some(line => line.some(p => !frame.contains(p.x,p.y,options.allowance+settings.pen.width/2))))
      throw Error('Rounded stroke outside the tape clearance.')
    return { job, matched, candidates: pairs.length }
  }
  const marks = [observation.a, observation.b].flatMap((bank,i) => bank.flatMap(p =>
    (span(p) < 2 ? [centre(p)] : [p.left, p.right]).map(u => frame.point(u, (2*i-1)*frame.half))))
  return { local: study('local'), global: study('global'), marks, limit,
    counts: [observation.a.length, observation.b.length] }
}
