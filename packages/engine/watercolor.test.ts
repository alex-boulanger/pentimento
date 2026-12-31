import { expect, test } from 'vitest'
import { watercolorFields, watercolorLayers } from './watercolor'
import { diffusionPaths } from './diffusion'
import { drawStudy } from './perception'
import { drawingLength } from './geometry'
import { N, W, H } from './raster'
import { reserveStrip, stripFrame } from './suture'

function scan(pixel: (x: number, y: number) => number[]) {
  const rgba = new Uint8ClampedArray(N * 4)
  for (let i = 0; i < N; i++) rgba.set([...pixel(i % W, Math.floor(i / W)), 255], i * 4)
  return rgba
}
const mask = { x: 105, y: 148.5, width: 42, length: 77, angle: -29 }
test('Plain paper and uniform washes stay empty, even with masked normalization', () => {
  for (const level of [255, 208]) {
    const fields = watercolorFields(
      scan(() => [level, level, level]),
      [mask],
    )
    expect(fields.Boundaries.every((v) => v === 0)).toBe(true)
    expect(diffusionPaths(fields, 0.4, 22)).toEqual([])
  }
})
test('Directional colour changes and pigment deposits survive the normalization', () => {
  const fields = watercolorFields(
    scan((x) => (x < 255 ? [249, 229, 228] : x < 265 ? [191, 180, 185] : [224, 241, 247])),
  )
  const i = 350 * W + 255
  for (const key of watercolorLayers) expect(fields[key].every((v) => v >= 0 && v <= 1)).toBe(true)
  expect(fields.Boundaries[i]).toBeGreaterThan(0.45)
  expect(fields.Direction[i]).toBeCloseTo(0.5)
  expect(fields.Deposits[i + 5]).toBeGreaterThan(0.4)
  expect(fields['Chromatic variation'][i + 10]).toBeGreaterThan(0.3)
})
test('Local calibration boosts a faded wash while preserving continuity across the selection', () => {
  const rgba = scan((x) => {
    const tone = x < 100 ? 110 : 230 + x / 28
    return [tone, tone + 3, tone + 5]
  })
  const sheet = watercolorFields(rgba)
  const fields = watercolorFields(rgba, [mask])
  const i = 300 * W
  const contrast = (field: Float32Array) => field[i + 183] - field[i + 360]
  expect(contrast(fields.Pigment)).toBeGreaterThan(contrast(sheet.Pigment))
  expect(fields.Pigment.slice(i + 260, i + 280)).toEqual(fields.Pigment.slice(i + W + 260, i + W + 280))
})
test('A faint central pool produces closed fronts, adjustable spread and clipped pen paths', () => {
  const rgba = scan((x, y) => {
    const v = Math.exp(-((x - W / 2) ** 2 + (y - H / 2) ** 2) / 6000)
    return [252 - 25 * v, 254 - 18 * v, 255 - 7 * v]
  })
  const fields = watercolorFields(rgba, [mask])
  const lines = diffusionPaths(fields, 0.55, 28)
  expect(lines.length).toBeGreaterThan(5)
  expect(lines.every((line) => drawingLength([line]) >= 18)).toBe(true)
  expect(lines.every((line) => line[0].x === line.at(-1)!.x && line[0].y === line.at(-1)!.y)).toBe(true)
  expect(drawingLength(lines)).not.toBe(drawingLength(diffusionPaths(fields, 0.95, 28)))
  const settings = {
    method: 'Diffusion' as const,
    scale: 1,
    amount: 0.55,
    watercolor: fields,
    allowance: 0.5,
    offset: 1,
  }
  const maps = new Uint8Array(17 * N)
  const job = drawStudy(maps, mask, settings).job!
  const frame = stripFrame(reserveStrip(mask))
  expect(job.paths.flat().every((p) => frame.contains(p.x, p.y, 0.6))).toBe(true)
  expect(job.gcode.match(/M3 S1000/g)).toHaveLength(job.paths.length)
  expect(drawStudy(maps, undefined, settings, mask).job!.gcode).toBe(job.gcode)
  expect(drawStudy(maps, undefined, settings).job!.ink).toBeGreaterThan(job.ink)
  expect(() => drawStudy(maps, mask, { ...settings, watercolor: undefined })).toThrow()
  expect(() => drawStudy(maps, mask, { ...settings, fronts: NaN })).toThrow()
})

test('A uniform wash inside straight paper margins does not generate a frame', () => {
  const fields = watercolorFields(
    scan((x, y) => (x < 28 || x > 510 || y < 38 || y > 720 ? [255, 255, 255] : [160, 195, 220])),
  )
  expect(fields.bounds.left).toBeGreaterThan(8)
  expect(fields.Boundaries.every((v) => v === 0)).toBe(true)
  expect(diffusionPaths(fields, 0.55, 28)).toEqual([])
})
