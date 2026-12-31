import { drawingLength, type Path, type Point } from './geometry'
import { machineJob } from './drawbot'
import { contours } from './sedimentation'
import type { Reserve } from './reserve'
import { reserveStrip, stripFrame, sutureSettings } from './suture'

export const defaultTranscription = { bands: 10, reach: 1, spacing: 0.9 }
type Controls = Pick<typeof defaultTranscription, 'bands' | 'spacing'>
type Scan = Pick<ImageData, 'width' | 'height' | 'data'>
type Sample = { u: number; v: number; tone: number }

// Solve (K + noise I) weights = observed tone deviations. The Gaussian
// covariance plus positive diagonal is positive definite, so no pivoting.
function fit(rows: Float64Array[], values: number[]) {
  for (let i = 0; i < rows.length; i++) {
    for (let j = i+1; j < rows.length; j++) {
      const ratio = rows[j][i]/rows[i][i]
      for (let k = i+1; k < rows.length; k++) rows[j][k] -= ratio*rows[i][k]
      values[j] -= ratio*values[i]
    }
  }
  for (let i = rows.length-1; i >= 0; i--) {
    for (let j = i+1; j < rows.length; j++) values[i] -= rows[i][j]*values[j]
    values[i] /= rows[i][i]
  }
  return values
}

export function inferWash(scan: Scan, mask: Reserve, allowance: number, reach: number, settings = sutureSettings, pigment?: (p:Point)=>number, reconstructed?: (x:number,y:number)=> number | undefined) {
  const { pen } = settings
  const { width, height, data } = scan
  if (![...Object.values(mask), allowance, reach].every(Number.isFinite) ||
      allowance < 0 || reach <= 0 || mask.length > 297 || !width || !height ||
      data.length !== width*height*4) throw Error('Invalid Transcription input.')
  const frame = stripFrame(reserveStrip(mask))
  const a = mask.length/2, b = mask.width/2
  const clearance = allowance + pen.width/2
  const du = a-clearance-0.001, dv = b-clearance-0.001
  if (Math.min(du,dv) <= 0) return

  function tone(u: number, v: number) {
    const {x,y} = frame.point(u,v)
    if (pigment) return x<0 || y<0 || x>=210 || y>=297 || frame.contains(x,y,-0.45) ? undefined : 100*pigment({x,y})
    const i = Math.floor(x*width/210), j = Math.floor(y*height/297)
    if (i < 0 || i >= width || j < 0 || j >= height ||
        frame.contains((i+0.5)*210/width,(j+0.5)*297/height)) return
    const n = 4*(j*width+i)
    return Math.hypot(255-data[n],255-data[n+1],255-data[n+2])*data[n+3]/(255*Math.sqrt(3))
  }

  // The structure tensor estimates the direction across the washes. Ignore
  // gradients that touch the mask so the tape edge cannot steer the drawing.
  let xx = 0, yy = 0, xy = 0
  for (let u = -a-24; u <= a+24; u += 2) for (let v = -b-24; v <= b+24; v += 2) {
    if (Math.abs(u)<a+2 && Math.abs(v)<b+2) continue
    const l = tone(u-2,v), r = tone(u+2,v), t = tone(u,v-2), d = tone(u,v+2)
    if (l === undefined || r === undefined || t === undefined || d === undefined) continue
    const x = r-l, y = d-t, weight = 1/Math.max(20,Math.hypot(x,y))
    xx += weight*x*x
    yy += weight*y*y
    xy += weight*x*y
  }
  const theta = Math.atan2(2*xy,xx-yy)/2
  const c = Math.cos(theta), s = Math.sin(theta)
  const coherence = Math.hypot(xx-yy,2*xy)/Math.max(1,xx+yy)

  // Two rings give the interpolator evidence of how tone changes as the
  // wash approaches the opening. Average small patches to suppress grain.
  const samples: Sample[] = []
  function add(u: number,v: number) {
    let sum = 0, count = 0
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const value = tone(u+i,v+j)
      if (value !== undefined) { sum += value; count++ }
    }
    if (count >= 5) samples.push({u,v,tone:sum/count})
  }
  const pitch = Math.max(3, (a+b)/40)
  for (const depth of [1.5,9]) for (const side of [-1,1]) {
    const step = depth < 2 ? pitch : pitch*2
    for (let u = -a+step/2; u < a; u += step) add(u,side*(b+depth))
    for (let v = -b+step/2; v < b; v += step) add(side*(a+depth),v)
  }
  if (samples.length < 6) return
  const mean = samples.reduce((sum,p) => sum+p.tone,0)/samples.length
  const scale = Math.max(6,Math.min(a,b)*0.43)
  const along = scale*reach*(1.6+7*coherence)
  function kernel(x: number,y: number) {
    const d = ((c*x+s*y)/scale)**2 + ((c*y-s*x)/along)**2
    return 0.72*Math.exp(-0.5*d) + 0.28*Math.exp(-3*d)
  }
  const rows = samples.map((p,i) => Float64Array.from(samples,(q,j) =>
    kernel(p.u-q.u,p.v-q.v) + (i === j ? 0.035 : 0)))
  const weights = fit(rows,samples.map(p => p.tone-mean))
  const cols = Math.ceil(du*2)+1, heightCells = Math.ceil(dv*2)+1
  const field = new Float32Array(cols*heightCells)
  const U = (x: number) => du*(2*x/(cols-1)-1)
  const V = (y: number) => dv*(2*y/(heightCells-1)-1)
  for (let i = 0; i < field.length; i++) {
    const u = U(i%cols), v = V(Math.floor(i/cols))
    let value = mean
    for (let j = 0; j < samples.length; j++) {
      const q = samples[j]
      value += weights[j]*kernel(u-q.u,v-q.v)
    }
    if (reconstructed) {
      const p=frame.point(u,v)
      const fill=reconstructed(p.x,p.y)
      if(fill!==undefined) {
        const blend=0.85*Math.min(1,(a-Math.abs(u))/5,(b-Math.abs(v))/5)
        value=value*(1-blend)+100*fill*blend
      }
    }
    field[i] = value
  }

  // Adapt to pale scans. Space small groups of isolines by tonal rank,
  // leaving more white between groups than within each group.
  const sorted = field.slice().sort()
  const rank = (f: number) => sorted[Math.floor(f*(sorted.length-1))]
  if (rank(0.98)-rank(0.02) < 4) return
  return { field, rank, cols, frame, U, V, clearance, settings }
}

export function transcribe(wash: ReturnType<typeof inferWash>, controls: Controls = defaultTranscription, phase = 0) {
  if (!wash) return
  const { field, rank, cols, frame, U, V, clearance, settings } = wash
  const { paper, pen, maxDrawingLength, maxStrokes } = settings
  const { bands, spacing } = controls
  if (!Number.isInteger(bands) || bands < 1 || bands > 24 || !Number.isFinite(spacing) || spacing <= 0)
    throw Error('Invalid contour settings.')
  const paths: Path[] = []
  let ink = 0
  const gap = Math.max(spacing,pen.width*2)
  const occupied = new Map<number,Point[]>()
  const key = (x: number,y: number) => x*100000+y
  for (const offset of [0,-0.17,0.17]) for (let k = 0; k < bands; k++) {
    const level = rank((k+0.5+offset+phase)/bands)
    for (const line of contours(field,cols,level)) {
      const path = line.map(({x,y}) => frame.point(U(x),V(y)))
      const length = drawingLength([path])
      if (length < 9 || ink+length+path.length*0.0015 > maxDrawingLength || paths.length >= maxStrokes) continue
      if (path.some(({x,y}) => x < paper.margin || x > paper.width-paper.margin ||
          y < paper.margin || y > paper.height-paper.margin)) continue
      // Densify only for proximity tests. Keep the original contour for plotting.
      const checks = path.flatMap((p,i) => {
        if (!i) return [p]
        const q = path[i-1], dx = p.x-q.x, dy = p.y-q.y
        const n = Math.max(1,Math.ceil(Math.hypot(dx,dy)/(gap/2)))
        return Array.from({length:n},(_,k) => ({x:p.x-dx*k/n,y:p.y-dy*k/n}))
      })
      if (checks.some(p => {
        const x = Math.floor(p.x/gap), y = Math.floor(p.y/gap)
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const near = occupied.get(key(x+i,y+j))
          if (near?.some(q => (q.x-p.x)**2 + (q.y-p.y)**2 < gap*gap)) return true
        }
        return false
      })) continue
      for (const p of checks) {
        const id = key(Math.floor(p.x/gap),Math.floor(p.y/gap))
        const bucket = occupied.get(id)
        if (bucket) bucket.push(p)
        else occupied.set(id,[p])
      }
      paths.push(path)
      ink += length+path.length*0.0015
    }
  }
  if (!paths.length) return
  const job = machineJob(paths,settings,true,false)
  if (job.paths.some(line => line.some(p => !frame.contains(p.x,p.y,clearance))))
    throw Error('Rounded stroke outside the mask clearance.')
  return job
}
