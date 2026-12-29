import { composition, type Composition, type PlotSettings } from '@pentimento/composition'
import type { Path, Point } from './geometry'
import { optimize, roundTrip } from './optimize'

export const drawbot = {
  draw: 1500, travel: 3000,
  up: { servo: 0, delay: 0.2 },
  down: { servo: 1000, delay: 0.1 },
} as const

interface Step {
  start: number
  finish: number
  from: Point
  to: Point
  down: boolean
  ink: number
}

function quantize(paths: Path[]) {
  return paths.map(path => {
    const rounded: Path = []
    for (const p of path) {
      const x = +p.x.toFixed(3), y = +p.y.toFixed(3)
      const prev = rounded.at(-1)
      if (!prev || prev.x !== x || prev.y !== y) rounded.push({ x, y })
    }
    if (rounded.length < 2) throw Error('A stroke collapses at machine precision.')
    return rounded
  })
}

/** A4 portrait coordinates stay in the preview until a move is serialized.
 *  Landscape rotation followed by the DrawBot Y flip maps (x,y) to (y,x). */
export function planPlot(input: Path[], config: Composition, optimizePaths = true) {
  const settings = composition.parse(config)
  return machineJob(input, settings, optimizePaths, settings.generator.type === 'resonance')
}

export function machineJob(input: Path[], settings: PlotSettings, optimizePaths: boolean, preserveOrder: boolean) {
  const { paper, maxStrokes, maxDrawingLength } = settings
  if (!input.length) throw Error('No strokes to plot.')
  const inside = ({ x, y }: Point) => Number.isFinite(x) && Number.isFinite(y) &&
    x >= paper.margin && x <= paper.width - paper.margin &&
    y >= paper.margin && y <= paper.height - paper.margin
  for (const path of input) {
    if (path.length < 2 || !path.every(inside)) throw Error('Invalid stroke or point outside the drawing area.')
  }
  const original = quantize(input)
  const before = roundTrip(original)
  const candidate = optimizePaths ? quantize(optimize(input, preserveOrder)) : original
  const paths = roundTrip(candidate) <= before ? candidate : original
  if (paths.length > maxStrokes || paths.some(p => !p.every(inside))) throw Error('Plot exceeds configured limits.')

  const commands = ['G21', 'G17', 'G90']
  const steps: Step[] = []
  const air: Path[] = []
  const origin = { x: 0, y: 0 }
  let position = origin, seconds = 0, ink = 0, down = false

  function step(to: Point, duration: number) {
    steps.push({ start: seconds, finish: seconds + duration, from: position, to, down, ink })
    position = to
    seconds += duration
  }
  function pen(lower: boolean) {
    down = lower
    const { servo, delay } = lower ? drawbot.down : drawbot.up
    commands.push('M3 S' + servo, 'G4 P' + delay)
    step(position, delay)
  }
  function move(to: Point) {
    const feed = down ? drawbot.draw : drawbot.travel
    const length = Math.hypot(to.x - position.x, to.y - position.y)
    if (!down) air.push([position, to])
    const xy = to === origin ? 'X0 Y0' : 'X' + to.y.toFixed(3) + ' Y' + to.x.toFixed(3)
    commands.push('G1 ' + xy + ' F' + feed)
    step(to, 60 * length / feed)
    if (down) ink += length
  }

  // Match ly_drawbot.toml, including repeated pen-up commands and dwells.
  pen(false)
  for (const path of paths) {
    pen(false)
    move(path[0])
    pen(true)
    for (let i = 1; i < path.length; i++) move(path[i])
    pen(false)
  }
  pen(false)
  move(origin)
  commands.push('M2')
  if (ink > maxDrawingLength + 1e-8) throw Error('Plot exceeds the drawing budget.')
  return { paths, before, travel: roundTrip(paths), ink, seconds, air, steps, gcode: commands.join('\n') + '\n' }
}

export type PlotJob = ReturnType<typeof planPlot>

export function playback(job: PlotJob, progress: number) {
  const time = Math.max(0, Math.min(1, progress)) * job.seconds
  let lo = 0, hi = job.steps.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (job.steps[mid].finish <= time) lo = mid + 1
    else hi = mid
  }
  const { from, to, start, finish, down, ink } = job.steps[lo]
  const t = finish === start ? 1 : (time - start) / (finish - start)
  const dx = (to.x - from.x) * t, dy = (to.y - from.y) * t
  return {
    x: from.x + dx, y: from.y + dy, down,
    fraction: progress >= 1 ? 1 : (ink + (down ? Math.hypot(dx, dy) : 0)) / job.ink,
  }
}
