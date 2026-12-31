import { expect, test } from 'vitest'
import { colourPaths, geometries, colourMethods } from './chromatic'
import { colourFields, colourGrid, components, type ColourLayer } from './colour'
import { drawStudy } from './perception'
import { reserveStrip, stripFrame } from './suture'
import { N, W, H } from './raster'

const rgba = new Uint8ClampedArray(4 * N)
for (let i = 0; i < N; i++) rgba.set(i % W < W / 2 ? [246, 219, 230, 255] : [219, 229, 237, 255], 4 * i)
const study = colourFields(rgba, 1)
const maps = new Uint8Array(N * 17)
maps.fill(220, 16 * N)
const reserve = { x: 83, y: 121, width: 69, length: 97, angle: -29 }
const ink = { ...reserve, x: 132, y: 176, angle: 15 }
const frames = [reserve, ink].map((m) => stripFrame(reserveStrip(m)))

test('The drawing grid and lab grid use identical signed offsets', () => {
  const preview = colourGrid(study, 'Palette vectors', -5, 6)
  const drawing = colourPaths('Displacement', study.palette, 'Grid', -5 / 15, 6, 0)
  expect(preview).toEqual(drawing)
})

test('All geometry and field pairs yield finite coordinates', () => {
  const layers: ColourLayer[] = [
    'Colour vectors',
    'Palette vectors',
    ...(Object.keys(study.channels) as ColourLayer[]),
  ]
  for (const layer of layers) {
    for (const geometry of geometries) {
      const paths = colourPaths('Displacement', components(study, layer), geometry, 0.5, 12, 23)
      expect(paths.length).toBeGreaterThan(0)
      expect(paths.every((path) => path.every((p) => Number.isFinite(p.x + p.y)))).toBe(true)
    }
  }
})

test('Spiral is continuous, rings close and radial lines leave the hub clear', () => {
  const draw = (geometry: (typeof geometries)[number]) =>
    colourPaths('Displacement', study.fixed, geometry, 0, 4, 0)
  expect(draw('Spiral')).toHaveLength(1)
  for (const line of draw('Circles')) expect(line[0]).toEqual(line.at(-1))
  expect(draw('Radial').every((path) => Math.hypot(path[0].x - 105, path[0].y - 148.5) > 1)).toBe(true)
})

test('Rays stay straight on constant colour and carry their bend after a wash', () => {
  const layer = new Float32Array(N).fill(0.25)
  const draw = (amount: number) =>
    colourPaths('Refraction', [layer], 'Parallel', amount, 5, 0).find((line) => line[0].y === 140)!
  expect(draw(1).every((p) => p.y === 140)).toBe(true)
  for (let y = 0; y < H; y++) for (let x = 130; x < 230; x++) layer[y * W + x] = y / H
  const bent = draw(1)
  const full = colourPaths('Refraction', [layer], 'Parallel', 1, 5, 0, Infinity).find(
    (line) => line[0].y === 140,
  )!
  expect(full[370].y).toBeGreaterThan(bent[370].y)
  expect(bent[70].y).toBe(140)
  expect(bent[370].y).toBeGreaterThan(bent[230].y)
  expect(draw(-1)[370].y).toBeLessThan(140)
  expect(draw(0).every((p) => p.y === 140)).toBe(true)
})

for (const method of colourMethods) {
  test(method + ' supports both masks and uncapped whole-sheet plotting', () => {
    const params = { method, scale: 1, amount: 0.5, spacing: 3, allowance: 0.5, planes: study.fixed }
    const both = drawStudy(maps, reserve, params, ink).job!
    const full = drawStudy(maps, undefined, params).job!
    expect(full.ink).toBeGreaterThan(8000)
    expect(full.ink).toBeGreaterThan(both.ink)
    expect(both.paths.flat().every((p) => frames.some((f) => f.contains(p.x, p.y, 0.6)))).toBe(true)
    expect(both.gcode.match(/M3 S1000/g)).toHaveLength(both.paths.length)
    expect(drawStudy(maps, reserve, { ...params, overlap: 4 }).tails.length).toBeGreaterThan(0)
    expect(() => drawStudy(maps, reserve, { ...params, planes: undefined })).toThrow()
  })
}

test('Waves respond to a head-on colour edge and oscillate beyond it', () => {
  const plane = new Float32Array(N)
  const draw = (strength = 0.55, wavelength = 42) =>
    colourPaths('Refraction', [plane], 'Parallel', strength, 5, 0, 50, wavelength).find(
      (line) => Math.abs(line[0].y - 140) < 0.001,
    )!
  expect(draw().every((p) => p.y === 140)).toBe(true)
  for (let i = 0; i < N; i++) if (i % W > 130) plane[i] = 0.5
  const waves = draw()
  expect(draw(0.55, 0).every((p) => p.y === 140)).toBe(true)
  expect(waves[80].y).toBe(140)
  expect(waves[105].y).toBeGreaterThan(148)
  expect(waves[144].y).toBeLessThan(132)
  expect(waves[186].y).toBeGreaterThan(146)
  expect(draw(-0.55)[105].y).toBeCloseTo(280 - waves[105].y)
  expect(draw(0.55, 84)[186].y).toBeLessThan(140)
  expect(draw(0).every((p) => p.y === 140)).toBe(true)
})
test('Waves spread sideways beyond a local mark, including on the second colour axis', () => {
  const plane = new Float32Array(N)
  for (let y = 350; y < 370; y++) plane.fill(0.7, y * W + 100, y * W + 120)
  const waves = colourPaths('Refraction', [new Float32Array(N), plane], 'Parallel', 0.55, 5, 0, 50, 42)
  const neighbour = waves.find((line) => line[0].y === 150)!
  expect(neighbour.slice(0, 70).every((p) => p.y === 150)).toBe(true)
  expect(neighbour.slice(130).some((p) => Math.abs(p.y - 150) > 1)).toBe(true)
})
