import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { proposal } from '../packages/composition'
import { planPlot, playback, type Path } from '../packages/engine'

const config = proposal('tension', 42)
const path = (...points: [number, number][]): Path => points.map(([x, y]) => ({ x, y }))
const read = (extension: string) =>
  readFileSync(new URL('../docs/calibration/a4.' + extension, import.meta.url), 'utf8')

test('matches the vpype-gcode LY DrawBot calibration including landscape rotation, dwells and return', () => {
  const paths = [...read('svg').matchAll(/points="([^"]+)"/g)].map(([, points]) =>
    points.split(' ').map(pair => {
      const [x, y] = pair.split(',').map(Number)
      return { x, y }
    }))
  expect(planPlot(paths, config, false).gcode).toBe(read('gcode'))
})

test('simulation includes pen delays, both origin trips and drawing time', () => {
  const job = planPlot([path([30,40], [55,40])], config, false)
  expect(job.ink).toBe(25)
  expect(job.travel).toBeCloseTo(50 + Math.hypot(55,40))
  expect(job.seconds).toBeCloseTo(job.travel / 50 + 1 + 0.9)
  const at = (seconds: number) => playback(job, seconds / job.seconds)
  expect(at(0.3)).toEqual({ x: 0, y: 0, down: false, fraction: 0 })
  expect(at(0.9).x).toBeCloseTo(15)
  expect(at(1.45)).toEqual({ x: 30, y: 40, down: true, fraction: 0 })
  expect(at(2).fraction).toBeCloseTo(0.5)
  expect(at(2.6).down).toBe(false)
  expect(playback(job, 1)).toEqual({ x: 0, y: 0, down: false, fraction: 1 })
})

test('rejects empty, nonfinite, degenerate, out-of-margin and over-budget drawings', () => {
  for (const paths of [[], [path([2,4])], [path([10,10], [10.0001,10])],
    [path([10,10], [0.9999,40])], [path([10,10], [150,297])],
    [path([10,10], [NaN,30])], [path([Infinity,9], [10,10])]]) {
    expect(() => planPlot(paths, config)).toThrow()
  }
  expect(() => planPlot([path([10,10], [200,290])], { ...config, maxDrawingLength: 200 })).toThrow()
  expect(() => planPlot(Array(11).fill(path([1,1], [20,1])), { ...config, maxStrokes: 10 })).toThrow()
})

test('joins shared endpoints but does not bridge small gaps or ambiguous junctions', () => {
  const a = path([10,10], [20,10]), b = path([30,10], [20,10])
  expect(planPlot([a,b], config).paths).toHaveLength(1)
  expect(planPlot([a,b], config, false).paths).toHaveLength(2)
  expect(planPlot([a,path([20.0001,10], [30,10])], config).paths).toHaveLength(2)
  expect(planPlot([a,b,path([20,10], [20,30])], config).paths).toHaveLength(3)
  expect(planPlot([a,b], proposal('resonance', 1)).paths).toEqual([a,b])
})

test('chooses shorter routes and loop seams without changing ink or input geometry', () => {
  const paths = [path([190,250],[190,260]), path([10,10],[20,10]),
    path([160,240],[170,240]), path([50,50],[30,50],[30,30],[50,50])]
  const snapshot = structuredClone(paths)
  const job = planPlot(paths, config)
  const edges = (lines: Path[]) => lines.flatMap(p => p.slice(1).map((b, i) =>
    [JSON.stringify(p[i]), JSON.stringify(b)].sort().join('/'))).sort()
  expect(job.travel).toBeLessThan(job.before)
  expect(edges(job.paths)).toEqual(edges(paths))
  expect(paths).toEqual(snapshot)
  expect(planPlot(paths, config).gcode).toBe(job.gcode)
  const loop = planPlot([paths[3]], config)
  expect(loop.paths[0][0]).toEqual({ x: 30, y: 30 })
  expect(loop.paths[0].at(-1)).toEqual(loop.paths[0][0])
})
