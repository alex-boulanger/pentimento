import { expect, test } from 'vitest'
import { colourFields, colourGrid, oklab } from './colour'
import { N, W } from './raster'

function wash(left: number[], right = left) {
  const pixels = new Uint8ClampedArray(N * 4)
  for (let i = 0; i < N; i++) pixels.set(i % W < 272 ? left : right, i * 4)
  return pixels
}

test('OKLab preserves neutral greys and the sRGB primaries', () => {
  const [l, a, b] = oklab(255, 255, 255)
  expect(l).toBeCloseTo(1, 6)
  expect(a).toBeCloseTo(0, 6)
  expect(b).toBeCloseTo(0, 6)
  expect(oklab(255, 0, 0)[0]).toBeCloseTo(0.627955, 5)
  expect(oklab(0, 255, 0)[1]).toBeLessThan(0)
  expect(oklab(0, 0, 255)[2]).toBeLessThan(0)
})

test('same lightness, different hues produce opposing displacements', () => {
  const pink = [246, 219, 230, 255],
    blue = [219, 229, 237, 255]
  const study = colourFields(wash(pink, blue), 1)
  const left = 384 * W + 80,
    right = left + 380,
    boundary = 384 * W + 266
  expect(study.channels.Lightness[left]).toBeCloseTo(study.channels.Lightness[right], 3)
  expect(study.channels['Local contrast'][boundary]).toBeLessThan(0.001)
  expect(study.channels['Colour distance'][boundary]).toBeGreaterThan(0.3)
  expect(study.fixed[0][left]).toBeGreaterThan(0)
  expect(study.fixed[0][right]).toBeLessThan(0)
  expect(study.explained).toBeCloseTo(1, 4)
  expect(study.palette[0][left]).toBeGreaterThan(0.9)
  expect(study.palette[0][right]).toBeLessThan(-0.9)
  expect(Math.abs(study.palette[1][left])).toBeLessThan(0.001)
  const grid = colourGrid(study, 'Palette vectors', 5, 5)
  expect(grid[0][60].x).toBeGreaterThan(34)
  expect(grid[0][360].x).toBeLessThan(176)
  expect(colourGrid(study, 'Palette vectors', 0, 5)[0][60]).toEqual({ x: 30, y: 5 })
  expect(colourGrid(study, 'Palette vectors', -5, 5)[0][60].x).toBeCloseTo(60 - grid[0][60].x)
})

test('white paper and flat colour have no palette variance or spurious structure', () => {
  for (const rgb of [
    [255, 255, 255, 255],
    [240, 185, 224, 255],
  ]) {
    const study = colourFields(wash(rgb), 0)
    expect(study.explained).toBe(0)
    for (const field of [...study.palette, study.channels.Structure, study.channels['Colour distance']])
      expect(field.every((v) => Math.abs(v) < 0.001)).toBe(true)
  }
})

test('paper borders do not create colour contrast in a flat wash', () => {
  const study = colourFields(wash([255, 255, 255, 255], [215, 194, 228, 255]), 2)
  expect(study.channels['Colour distance'][W * 300 + 272]).toBeLessThan(0.001)
  expect(study.palette[0][W * 300 + 272]).toBeCloseTo(0, 4)
})
