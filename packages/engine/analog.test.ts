import { test, expect } from 'vitest'
import { analogBands, defaultMix, mixAnalog } from './analog'
import { colourPaths } from './chromatic'
import { drawStudy } from './perception'
import { N, W } from './raster'

test('Analog scales isolate broad tone and signed detail without mutating the perception maps', () => {
  const maps = new Uint8Array(17 * N)
  maps.fill(128, 16 * N)
  const flat = analogBands(maps)
  expect(flat.Medium.every((v) => v === 0)).toBe(true)
  expect(flat.Micro.every((v) => v === 0)).toBe(true)
  const center = 300 * W + 200
  maps[16 * N + center] = 255
  const bands = analogBands(maps)
  expect(bands.Micro[center]).toBeGreaterThan(bands.Medium[center])
  expect(bands.Micro[center + 3]).toBeLessThan(0)
  expect(mixAnalog(bands, { Macro: 0, Medium: 0, Micro: 0 }).field.every((v) => v === 0)).toBe(true)
  const mixed = mixAnalog(bands, defaultMix)
  expect(mixed.field[center]).toBeGreaterThan(mixed.field[0])
  expect(maps[16 * N + center]).toBe(255)
})

const edge = new Float32Array(N).map((_, i) => (i % W > 130 ? 0.4 : 0))
const zeros = new Float32Array(N)
function profile(activity: number, adaptation: number, second?: Float32Array) {
  const paths = colourPaths('Refraction', [edge, second], 'Parallel', 0.55, 5, 0, 50, 42, {
    adaptation,
    activity: new Float32Array(N).fill(activity),
    interference: !!second,
  })
  return paths
    .find((line) => line[0].y === 140)!
    .slice(110, 390)
    .map((p) => p.y - 140)
}
test('Adaptive waves tighten over deposits and stay quieter over pale paper', () => {
  const changes = (line: number[]) => line.filter((v, i) => v * line[i - 1] < 0).length
  const light = profile(0.05, 1),
    dark = profile(0.9, 1)
  expect(changes(dark)).toBeGreaterThan(changes(light) * 2)
  expect(Math.max(...dark)).toBeGreaterThan(Math.max(...light))
  expect(changes(profile(0.05, 0))).toEqual(changes(profile(0.9, 0)))
})
test('Signed colour axes can reinforce and cancel before displacement is limited', () => {
  const single = profile(0.5, 0, zeros)
  const same = profile(0.5, 0, edge)
  const opposite = profile(
    0.5,
    0,
    edge.map((v) => -v),
  )
  expect(Math.abs(same[0])).toBeGreaterThan(Math.abs(single[0]))
  expect(Math.abs(opposite[0])).toBeLessThan(Math.abs(single[0]))
  expect(same.some((v, i) => Math.abs(v) < Math.abs(single[i]))).toBe(true)
})

test('The same mix drives height, displacement and both wave modes without changing the source', () => {
  const maps = new Uint8Array(17 * N)
  maps.set(
    edge.map((v) => 255 * v),
    16 * N,
  )
  const { field, activity } = mixAnalog(analogBands(maps), defaultMix)
  const original = field.slice()
  const common = { scale: 1, amount: 0.55, spacing: 4, angle: 27, allowance: 0.5 }
  const jobs = [
    drawStudy(maps, undefined, { ...common, method: 'Relief', heightField: field }),
    drawStudy(maps, undefined, { ...common, method: 'Displacement', planes: [field] }),
    ...[false, true].map((interference) =>
      drawStudy(maps, undefined, {
        ...common,
        method: 'Refraction',
        planes: interference ? [edge, field] : [field],
        wavelength: 42,
        response: { activity, adaptation: 0.8, interference },
      }),
    ),
  ]
  for (const { job } of jobs) {
    expect(job!.ink).toBeGreaterThan(0)
    expect(job!.gcode).not.toMatch(/NaN|Infinity/)
  }
  expect(new Set(jobs.map(({ job }) => job!.ink)).size).toBe(4)
  expect(field.every((value, i) => value === original[i])).toBe(true)
})
