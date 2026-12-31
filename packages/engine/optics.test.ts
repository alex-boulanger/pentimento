import { expect, test } from 'vitest'
import { adaptDensity, caustics, chromaticMoire, opticalMethods } from './optics'
import { drawStudy } from './perception'
import { W, H, N } from './raster'
import { stripFrame, reserveStrip } from './suture'

const blank = new Float32Array(N)
const spot = blank.map((_, i) =>
  Math.exp(-((((i % W) - W / 2) ** 2 + (Math.floor(i / W) - H / 2) ** 2) / 1500)),
)
const maps = new Uint8Array(N * 17)
maps.set(
  spot.map((v) => 255 * v),
  16 * N,
)

test('Caustics focuses on local pigment changes in both axes, with signed focus', () => {
  const base = caustics(blank, 0.8, 5, 0, 6)
  const near = caustics(spot, 0.8, 5, 0, 6)
  const far = caustics(spot, -0.8, 5, 0, 6)
  const index = base.findIndex((line) => line[0].y === 140)
  const p = base[index][190],
    q = near[index][190],
    r = far[index][190]
  expect(q.x).toBeGreaterThan(p.x + 1)
  expect(q.y).toBeGreaterThan(p.y + 1)
  expect(q.x + r.x).toBeCloseTo(p.x * 2)
  expect(q.y + r.y).toBeCloseTo(p.y * 2)
  expect(near[index][10].x).toBeCloseTo(base[index][10].x, 10)
  expect(near[index][10].y).toBeCloseTo(base[index][10].y, 10)
})

test('Each colour axis changes only its own screen', () => {
  const draw = (a: Float32Array, b: Float32Array) => chromaticMoire([a, b], 0.8, 10, 0, 8)
  const base = draw(blank, blank)
  const first = draw(spot, blank),
    second = draw(blank, spot)
  const middle = base.length / 2
  const moved = (lines: typeof base, i: number) =>
    lines[i].some((p, j) => p.x !== base[i][j].x || p.y !== base[i][j].y)
  expect(moved(first, Math.floor(middle / 2))).toBe(true)
  expect(moved(second, Math.floor(1.5 * middle))).toBe(true)
  expect(base.every((_, i) => !moved(i < middle ? second : first, i))).toBe(true)
  expect(() => chromaticMoire([blank], 0.8, 2, 0, 8)).toThrow()
})

test('Adaptive density compresses in both directions, preserves closed paths and reverses in pale mode', () => {
  const square = [
    { x: 100, y: 143.5 },
    { x: 110, y: 143.5 },
    { x: 110, y: 153.5 },
    { x: 100, y: 153.5 },
    { x: 100, y: 143.5 },
  ]
  const draw = (density: number) => adaptDensity([square], maps, density)[0]
  expect(draw(0)).toEqual(square)
  const dark = draw(1),
    pale = draw(-1)
  for (const axis of ['x', 'y'] as const) {
    expect(dark[2][axis] - dark[0][axis]).toBeLessThan(9)
    expect(pale[2][axis] - pale[0][axis]).toBeGreaterThan(11)
  }
  expect(dark.at(-1)).toEqual(dark[0])
  expect(adaptDensity([square], new Uint8Array(N * 17).fill(128), 1)).toEqual([square])
})
for (const method of opticalMethods) {
  test(method + ' clips a shifted density study to a rotated reserve and exports the same strokes', () => {
    const mask = { x: 105, y: 148, length: 75, width: 38, angle: 34 }
    const frame = stripFrame(reserveStrip(mask))
    const settings = {
      method,
      scale: 1,
      amount: 0.7,
      allowance: 0.5,
      density: 0.9,
      offset: -2,
      angle: 25,
      planes: [spot, blank] as const,
    }
    const job = drawStudy(maps, mask, settings).job!
    expect(job.paths.length).toBeGreaterThan(5)
    expect(job.paths.flat().every((p) => frame.contains(p.x, p.y, 0.6))).toBe(true)
    expect(job.gcode.match(/M3 S1000/g)).toHaveLength(job.paths.length)
    expect(() => drawStudy(maps, mask, { ...settings, density: NaN })).toThrow()
    expect(() => drawStudy(maps, mask, { ...settings, planes: undefined })).toThrow()
  })
}
