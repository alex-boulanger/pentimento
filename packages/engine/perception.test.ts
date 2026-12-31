import { expect, test } from 'vitest'
import { drawStudy, experiments, reserveStrip, stripFrame, drawingLength } from './index'

const mask = { x: 105, y: 148.5, length: 118, width: 52, angle: -29 }
const frame = stripFrame(reserveStrip(mask))
const N = 543 * 768
const maps = new Uint8Array(N * 17)
for (let y = 0; y < 768; y++)
  for (let x = 0; x < 543; x++) {
    const i = y * 543 + x
    const offset = y - 384 - 12 * Math.sin(x / 65)
    const peak = Math.exp(-(offset ** 2) / 50)
    maps[8 * N + i] = peak * 255
    maps[5 * N + i] = peak * 180
    maps[16 * N + i] = 255 * Math.exp(-(offset ** 2) / 10000)
  }
for (const method of experiments) {
  const settings = { method, scale: 1, amount: 0.65, allowance: 1.75 }
  test(method + ' clips and preserves registration after rounding', () => {
    const { job, sheet } = drawStudy(maps, mask, settings)
    expect(job?.paths.length).toBeGreaterThan(0)
    expect(job!.paths.every((p) => drawingLength([p]) > 4.95)).toBe(true)
    expect(job!.paths.flat().every((p) => frame.contains(p.x, p.y, 1.85))).toBe(true)
    expect(sheet?.flat().some((p) => !frame.contains(p.x, p.y))).toBe(true)
    expect(drawStudy(maps, mask, settings).job?.gcode).toEqual(job!.gcode)
  })
  test(method + ' leaves blank sheets and empty insets alone', () => {
    expect(drawStudy(new Uint8Array(17 * N), mask, settings).job).toBeUndefined()
    expect(drawStudy(maps, { ...mask, width: 2 }, settings).job).toBeUndefined()
  })
}

test('dense relief retains all sections beyond both former plot limits', () => {
  const dense = new Uint8Array(N * 17)
  dense.fill(128, 16 * N)
  const reserve = { x: 105, y: 148.5, length: 270, width: 180, angle: -90 }
  const { sheet, job } = drawStudy(dense, reserve, {
    method: 'Relief',
    scale: 1,
    allowance: 0.5,
    amount: 0.5,
  })
  expect(sheet.length).toBeGreaterThan(150)
  expect(job!.paths.length).toBeGreaterThan(150)
  expect(job!.ink).toBeGreaterThan(25000)
  expect(job!.gcode.match(/M3 S1000/g)).toHaveLength(job!.paths.length)
})

test('Relief stays registered to a dark wash as height changes', () => {
  const band = new Uint8Array(17 * N)
  band.fill(255, 16 * N + 350 * 543, 16 * N + 418 * 543)
  for (const amount of [0, 0.55, 1]) {
    const { sheet } = drawStudy(band, mask, { method: 'Relief', scale: 1, amount, allowance: 0.5 })
    const heights = sheet.map((path) => path[0].y).sort((a, b) => a - b)
    expect(heights.length).toBeGreaterThan(10)
    expect(Math.abs((heights[0] + heights.at(-1)!) / 2 - 148.5)).toBeLessThan(1.5)
    expect(heights.every((y, i) => !i || y - heights[i - 1] >= 0.379)).toBe(true)
  }
})

test('Relief rotates and changes pitch in physical sheet coordinates', () => {
  const solid = new Uint8Array(17 * N)
  solid.fill(180, 16 * N)
  const settings = { method: 'Relief' as const, scale: 1, amount: 0.5, allowance: 0.5, angle: 90 }
  const vertical = drawStudy(solid, mask, { ...settings, spacing: 1 }).job!
  expect(vertical.paths.every((line) => line.every((p) => p.x === line[0].x))).toBe(true)
  expect(vertical.paths.length).toBeGreaterThan(
    drawStudy(solid, mask, { ...settings, spacing: 2 }).job!.paths.length,
  )
  expect(() => drawStudy(solid, mask, { ...settings, spacing: 0 })).toThrow()
})

for (const method of experiments) {
  test(method + ' overlap follows painted continuations and respects the rounded tip clearance', () => {
    const settings = { method, scale: 1, amount: 0.75, allowance: 0.5 }
    const strict = drawStudy(maps, mask, settings)
    const extended = drawStudy(maps, mask, { ...settings, overlap: 4 })
    expect(strict.tails).toHaveLength(0)
    expect(extended.tails.length).toBeGreaterThan(0)
    expect(
      extended.tails.every(([a], i) =>
        extended.tails.slice(i + 1).every(([b]) => Math.hypot(a.x - b.x, a.y - b.y) >= 4),
      ),
    ).toBe(true)
    expect(extended.job!.ink).toBeGreaterThan(strict.job!.ink)
    expect(extended.job!.paths.flat().every((p) => frame.contains(p.x, p.y, -3.9))).toBe(true)
    expect(extended.tails.every((t) => !frame.contains(t.at(-1)!.x, t.at(-1)!.y))).toBe(true)
    const emptyBanks = maps.slice()
    for (let i = 0; i < N; i++)
      if (!frame.contains((((i % 543) + 0.5) * 210) / 543, ((Math.floor(i / 543) + 0.5) * 297) / 768))
        emptyBanks[16 * N + i] = 0
    expect(drawStudy(emptyBanks, mask, { ...settings, overlap: 4 }).tails).toHaveLength(0)
  })
}

test('Relief offset shifts folds along the section normal before mask clipping', () => {
  const band = new Uint8Array(17 * N)
  band.fill(255, 16 * N + 350 * 543, 16 * N + 418 * 543)
  const settings = { method: 'Relief' as const, scale: 1, amount: 0.55, allowance: 0.5 }
  const original = drawStudy(band, mask, settings)
  for (const offset of [-3.2, 4.5]) {
    const shifted = drawStudy(band, mask, { ...settings, offset })
    expect(shifted.sheet[0][0].y - original.sheet[0][0].y).toBeCloseTo(offset)
    expect(shifted.job!.paths.flat().every((p) => frame.contains(p.x, p.y, 0.6))).toBe(true)
    expect(shifted.job!.gcode).not.toBe(original.job!.gcode)
  }
  expect(() => drawStudy(band, mask, { ...settings, offset: NaN })).toThrow()
})

const settings = { scale: 1, amount: 0.7, allowance: 0.5, spacing: 2 }
function wash() {
  const raster = new Uint8Array(17 * N)
  for (let y = 0; y < 768; y++)
    for (let x = 0; x < 543; x++) {
      raster[16 * N + y * 543 + x] = 50 + 200 * Math.exp(-((x - 271) ** 2 + (y - 384) ** 2) / 2200)
    }
  return raster
}

test('Relief inverts, smooths and shifts a fold around the same baseline', () => {
  const pigment = wash()
  const row = (amount: number, smoothing = 2, horizontal = 0) => {
    const { sheet } = drawStudy(pigment, mask, {
      ...settings,
      method: 'Relief',
      amount,
      smoothing,
      horizontal,
    })
    return sheet.reduce((a, b) => (Math.abs(a[0].y - 148) < Math.abs(b[0].y - 148) ? a : b))
  }
  const centre = (line: ReturnType<typeof row>) => line[Math.floor(line.length / 2)]
  const flat = centre(row(0))
  const raised = centre(row(1))
  expect(raised.y).toBeLessThan(flat.y)
  expect(centre(row(-1)).y).toBeGreaterThan(flat.y)
  expect(centre(row(1, 8)).y).toBeGreaterThan(raised.y)
  expect(centre(row(1, 2, 6)).x).toBeGreaterThan(raised.x)
})

test('Current follows measured tangents and can blend out their influence', () => {
  const raster = wash()
  raster.fill(180, 5 * N, 6 * N)
  const draw = (angle: number, noise: number) => {
    raster.fill(angle, 9 * N, 10 * N)
    return drawStudy(raster, mask, { ...settings, method: 'Relief', deformation: 'Current', noise }).job!
  }
  const straight = draw(0, 0)
  expect(straight.paths.every((line) => line.every((p) => p.y === line[0].y))).toBe(true)
  expect(draw(36, 0).gcode).not.toBe(straight.gcode)
  expect(draw(0, 1).gcode).toBe(draw(36, 1).gcode)
})

test('Gravity draws rows toward a deposit from both sides', () => {
  const pigment = wash()
  const { sheet } = drawStudy(pigment, mask, { ...settings, method: 'Relief', deformation: 'Gravity' })
  for (const y of [136, 160]) {
    const line = sheet.find((path) => Math.abs(path[0].y - y) < 0.1)!
    const middle = line[Math.floor(line.length / 2)]
    expect(Math.abs(middle.y - 148.5)).toBeLessThan(Math.abs(y - 148.5) - 1)
  }
})

test('Orbit builds nested closed rings and leaves the paper margin blank', () => {
  const deposit = wash()
  for (let i = 0; i < N; i++) if (deposit[16 * N + i] < 56) deposit[16 * N + i] = 0
  const { sheet } = drawStudy(deposit, mask, { ...settings, method: 'Orbit' })
  const rings = sheet.filter((line) => line[0].x === line.at(-1)!.x && line[0].y === line.at(-1)!.y)
  expect(rings.length).toBeGreaterThan(5)
  expect(sheet.flat().every((p) => Math.hypot(p.x - 105, p.y - 148.5) < 42)).toBe(true)
  expect(rings.some((line) => line.some((p) => p.x < 100) && line.some((p) => p.x > 110))).toBe(true)
})

test('Vortex curls back against the incoming flow and opens up at zero swirl', () => {
  const pigment = wash()
  const draw = (amount: number, spacing = 2) =>
    drawStudy(pigment, mask, { ...settings, method: 'Vortex', spacing, amount }).sheet
  const straight = draw(0)
  expect(straight.every((line) => line.every((p) => p.y === line[0].y))).toBe(true)
  const curled = draw(1)
  expect(
    curled.some(
      (line) =>
        line.some((p, i) => i > 0 && p.x < line[i - 1].x - 0.2) &&
        line.some((p, i) => i > 0 && p.x > line[i - 1].x + 0.2),
    ),
  ).toBe(true)
  expect(drawingLength(draw(1, 5))).toBeLessThan(drawingLength(curled))
})

test('A uniform wash creates no artificial eddies, ripples or orbit centres', () => {
  const uniform = new Uint8Array(17 * N)
  uniform.fill(110, 16 * N)
  for (const method of ['Relief', 'Vortex', 'Orbit'] as const) {
    const params = { ...settings, method, deformation: 'Current' as const, noise: 1 }
    const full = drawStudy(uniform, mask, { ...params, amount: 1 })
    const zero = drawStudy(uniform, mask, { ...params, amount: 0 })
    expect(full.job!.gcode === zero.job!.gcode).toBe(true)
    if (method === 'Orbit') {
      const ring = full.sheet.find((line) => line[0].x === line.at(-1)!.x && drawingLength([line]) > 100)!
      const radius = ring.map((p) => Math.hypot(p.x - 105, p.y - 148.5))
      expect(Math.max(...radius) - Math.min(...radius)).toBeLessThan(0.1)
    }
  }
})

test('A faint wash bends the ink even when the strongest deposit stays fixed', () => {
  const pigment = wash()
  const changed = pigment.slice()
  for (let y = 285; y < 400; y++)
    for (let x = 330; x < 440; x++) {
      changed[16 * N + y * 543 + x] += Math.round(20 * Math.exp(-((x - 385) ** 2 + (y - 340) ** 2) / 650))
    }
  for (const method of ['Vortex', 'Orbit'] as const) {
    const params = { ...settings, method }
    const before = drawStudy(pigment, mask, params)
    const after = drawStudy(changed, mask, params)
    expect(before.job!.gcode === after.job!.gcode).toBe(false)
  }
})

test('Ink-only and full-sheet plots use the same paths and preserve the pen margin', () => {
  const pigment = wash()
  const params = { ...settings, method: 'Relief' as const, overlap: 4 }
  const whole = drawStudy(pigment, undefined, params)
  const ink = drawStudy(pigment, undefined, params, mask)
  expect(whole.job!.ink).toBeGreaterThan(ink.job!.ink)
  expect(whole.job!.paths.flat().every((p) => p.x >= 1.1 && p.y >= 1.1 && p.x <= 208.9 && p.y <= 295.9)).toBe(
    true,
  )
  expect(ink.tails).toHaveLength(0)
  expect(ink.job!.paths.flat().every((p) => frame.contains(p.x, p.y, 0.6))).toBe(true)
  expect(ink.job!.gcode === drawStudy(pigment, mask, { ...params, overlap: 0 }).job!.gcode).toBe(true)
})

test('Two masks share one stroke across intersections and lift across sub-step gaps', () => {
  const pigment = new Uint8Array(N * 17)
  pigment.fill(128, 16 * N)
  const params = { ...settings, method: 'Relief' as const, amount: 0, allowance: 0 }
  const left = { x: 85.25, y: 148, length: 40, width: 24, angle: 0 }
  const right = { ...left, x: 125.25 }
  const plot = (extra?: typeof right) => drawStudy(pigment, left, params, extra).job!
  expect(plot(left).gcode === plot().gcode).toBe(true)
  const separate = plot(right)
  expect(separate.paths.length).toBe(2 * plot().paths.length)
  expect(
    separate.paths.every((line) => line.every((p) => p.x < 105.25) || line.every((p) => p.x > 105.25)),
  ).toBe(true)
  const joined = plot({ ...right, x: 110 })
  expect(joined.paths.length).toBe(plot().paths.length)
  expect(joined.paths.every((line) => drawingLength([line]) > 64)).toBe(true)
})

test('Rotated masks clip the union without joining through unselected paint', () => {
  const other = { ...mask, angle: 58, x: 139, y: 152 }
  const second = stripFrame(reserveStrip(other))
  const job = drawStudy(wash(), mask, { ...settings, method: 'Orbit' }, other).job!
  expect(job.paths.flat().some((p) => !frame.contains(p.x, p.y))).toBe(true)
  for (const line of job.paths)
    expect(
      line.every((p, i) => {
        const q = line[i - 1] ?? p
        const x = (p.x + q.x) / 2,
          y = (p.y + q.y) / 2
        return frame.contains(x, y, 0.6) || second.contains(x, y, 0.6)
      }),
    ).toBe(true)
})

test('Smart overlap reserves a crowded crossing for the best aligned colour edge', () => {
  const panel = { x: 105, y: 141, angle: 0, length: 60, width: 5 }
  const pigment = new Uint8Array(N * 17)
  pigment.fill(145, 16 * N)
  // Two parallel strokes fit inside. Only the later one follows a strong edge.
  const row = Math.floor((142 * 768) / 297)
  pigment.fill(255, 15 * N + row * 543, 15 * N + (row + 1) * 543)
  const result = drawStudy(pigment, panel, {
    ...settings,
    method: 'Displacement',
    geometry: 'Parallel',
    planes: [new Float32Array(N)],
    overlap: 5,
  })
  expect(result.tails).toHaveLength(2)
  expect(result.tails.every((t) => t.every((p) => p.y === 142))).toBe(true)
  expect(result.job!.paths.flat().some((p) => p.y === 140)).toBe(true)
  expect(
    result
      .job!.paths.flat()
      .filter((p) => p.y === 140)
      .every((p) => p.x > 75 && p.x < 135),
  ).toBe(true)
})

test('All drawing methods apply offsets before clipping and exporting', () => {
  const pigment = wash()
  const planes = [new Float32Array(N).fill(0.25)] as const
  for (const method of [...experiments, 'Displacement', 'Refraction'] as const) {
    const params = { ...settings, method, planes, angle: 24, spacing: 3, overlap: 4 }
    const base = drawStudy(pigment, mask, params)
    const shifted = drawStudy(pigment, mask, { ...params, offset: 2 })
    expect(shifted.job!.gcode === base.job!.gcode).toBe(false)
    expect(shifted.job!.paths.flat().every((p) => frame.contains(p.x, p.y, -3.9))).toBe(true)
    expect(shifted.tails.every((t) => t.every((p) => frame.contains(p.x, p.y, -3.9)))).toBe(true)
  }
})
