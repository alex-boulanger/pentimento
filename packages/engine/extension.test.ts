import { expect, test } from 'vitest'
import {
  brushStudy,
  analyzeExtension,
  brushDefaults,
  drawExtension,
  overlapJob,
  reserveStrip,
  stripFrame,
  sutureSettings,
  defaultSuture,
  sutureGestures,
  type Brush,
  type Path,
} from './index'

const mask = { x: 105, y: 148.5, length: 118, width: 40, angle: -24 }
const frame = stripFrame(reserveStrip(mask))
function painting(
  hidden = 255,
  blank = false,
  fade = 1,
  grain = 0,
  prediction?: Parameters<typeof analyzeExtension>[2],
) {
  const width = 630,
    height = 891,
    data = new Uint8ClampedArray(width * height * 4)
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = (i + 0.5) / 3,
        y = (j + 0.5) / 3,
        u = frame.along(x, y)
      const n = 4 * (j * width + i)
      const ink = grain
        ? grain * ((i * 17 + j * 31) % 3)
        : blank
          ? 0
          : fade * (u < 0 ? 138 + 70 * Math.sin(u * 1.3) : 26 + 6 * Math.cos(u))
      const rgb = frame.contains(x, y)
        ? [hidden, hidden, hidden]
        : [255 - ink * 0.7, 255 - ink, 255 - ink * 0.5]
      data.set([...rgb, 255], n)
    }
  return analyzeExtension({ width, height, data }, mask, prediction)
}
const scan = painting(),
  changed = painting(0),
  empty = painting(255, true)
const outside = (path: Path) => path.some((p) => !frame.contains(p.x, p.y, 0.6))
for (const brush of Object.keys(brushDefaults) as Brush[]) {
  test(brush + ' depends only on visible paint and the take', () => {
    const job = drawExtension(scan, brush, 0.5, 1)!
    expect(job.paths.length).toBeGreaterThan(0)
    expect(job.paths.length).toBeLessThanOrEqual(150)
    expect(job.ink).toBeLessThanOrEqual(8000)
    expect(job.paths.some(outside)).toBe(false)
    expect(drawExtension(changed, brush, 0.5, 1)?.gcode).toEqual(job.gcode)
    expect(drawExtension(scan, brush, 0.5, 2)?.gcode).not.toEqual(job.gcode)
    expect(drawExtension(empty, brush, 0.5, 1)).toBeUndefined()
    const points = job.paths.flat()
    if (brush !== 'Undercurrent')
      expect(points.filter((p) => frame.along(p.x, p.y) < 0).length).toBeGreaterThan(points.length * 0.6)
  })
  test(brush + ' only authorizes selected endpoints on paint', () => {
    const base = drawExtension(scan, brush, 0.5, 1)!
    expect(overlapJob(scan, base, 0.5, 0, 1)).toBe(base)
    const result = overlapJob(scan, base, 0.5, 2, 1)!
    expect(result.paths.filter(outside).length).toBeGreaterThan(0)
    expect(result.paths.filter(outside).length).toBeLessThanOrEqual(
      Math.min(8, Math.ceil(base.paths.length * 0.15)),
    )
    expect(result.paths.every((path) => !outside(path.slice(1, -1)))).toBe(true)
    expect(result.paths.flat().every((p) => frame.contains(p.x, p.y, -1.9))).toBe(true)
    expect(result.ink).toBeLessThanOrEqual(sutureSettings.maxDrawingLength)
    expect(overlapJob(changed, base, 0.5, 2, 1)?.gcode).toEqual(result.gcode)
    expect(overlapJob(empty, base, 0.5, 2, 1)).toBe(base)
    expect(() => overlapJob(scan, base, 0.5, 9, 1)).toThrow()
  })
}

test('placement diagnostics track the chosen take without altering the drawing or analysis', () => {
  const before = scan.grid.map((f) => ({ ...f }))
  const first = brushStudy(scan, 'Hatching', 0.5, 1)
  expect(first.starts.length).toBeGreaterThan(0)
  expect(first.job?.gcode).toEqual(drawExtension(scan, 'Hatching', 0.5, 1)?.gcode)
  expect(first.starts).toEqual(brushStudy(changed, 'Hatching', 0.5, 1).starts)
  expect(first.starts).toEqual(brushStudy(scan, 'Hatching', 0.5, 2).starts)
  expect(scan.grid).toEqual(before)
})

test('faint washes retain their tonal range and texture while paper grain stays quiet', () => {
  const faint = painting(255, false, 0.12)
  const avg = (key: 'tone' | 'texture') =>
    scan.arrivals.reduce((sum, q, i) => sum + Math.abs(q[key] - faint.arrivals[i][key]), 0) /
    scan.arrivals.length
  expect(avg('tone')).toBeLessThan(0.08)
  expect(avg('texture')).toBeLessThan(0.09)
  expect(Math.max(...faint.arrivals.map((p) => p.tone))).toBeGreaterThan(0.7)
  const grain = painting(255, false, 0, 1)
  for (const name of Object.keys(brushDefaults) as Brush[]) {
    expect(drawExtension(faint, name, 0.5, 1)).toBeDefined()
    expect(drawExtension(grain, name, 0.5, 1)).toBeUndefined()
  }
})
test('guides start at painted edges, cross the gap and stay fixed across takes', () => {
  for (const name of Object.keys(brushDefaults) as Brush[]) {
    const first = brushStudy(scan, name, 0.5, 1, brushDefaults, 0)
    const second = brushStudy(scan, name, 0.5, 123, brushDefaults, 0)
    const expressive = brushStudy(scan, name, 0.5, 4, brushDefaults, 1)
    expect(first.job!.gcode).toEqual(second.job!.gcode)
    expect(first.spines).toEqual(expressive.spines)
    expect(first.starts.every((p) => !frame.contains(p.x, p.y, 2.1))).toBe(true)
    expect(
      first.spines.some(
        (line) =>
          Math.abs(frame.across(line[0].x, line[0].y) - frame.across(line.at(-1)!.x, line.at(-1)!.y)) > 36,
      ),
    ).toBe(true)
    expect(expressive.job!.paths.some(outside)).toBe(false)
    expect(expressive.job!.paths.map((line) => [line[0], line.at(-1)])).toEqual(
      first.job!.paths.map((line) => [line[0], line.at(-1)]),
    )
  }
})

test('all-edge Suture connects supported painted ends, including faded washes', () => {
  const options = { ...defaultSuture, threshold: 20 }
  expect(sutureGestures(empty, options).job).toBeUndefined()
  for (const analysis of [scan, painting(255, false, 0.12)]) {
    const result = sutureGestures(analysis, options)
    expect(result.matched).toBeGreaterThan(1)
    expect(result.marks.length).toBe(2 * result.matched)
    expect(result.job!.paths.some(outside)).toBe(false)
    expect(result.job!.ink).toBeLessThanOrEqual(8000)
    expect(result.job!.paths.length).toBeLessThanOrEqual(150)
    for (const path of result.spines) {
      // The fixture is a set of parallel painted bands. No sideways drift.
      expect(frame.along(path[0].x, path[0].y)).toBeCloseTo(frame.along(path.at(-1)!.x, path.at(-1)!.y), 3)
      expect(
        Math.abs(frame.across(path[0].x, path[0].y) - frame.across(path.at(-1)!.x, path.at(-1)!.y)),
      ).toBeCloseTo(mask.width)
    }
  }
  expect(sutureGestures(changed, options).job!.gcode).toEqual(sutureGestures(scan, options).job!.gcode)
})

test('LaMa guides interior ink while preserving observed arrivals and plot bounds', () => {
  const width = 210,
    height = 297,
    data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (x > 100 && frame.contains(x, y)) data.set([115, 80, 130, 255], 4 * (y * width + x))
    }
  const guided = painting(255, false, 1, 0, { width, height, data })
  expect(guided.arrivals).toEqual(scan.arrivals)
  expect(guided.reconstructed(0, 0)).toBeUndefined()
  expect(guided.at({ x: 110, y: 148 }).tone).toBeGreaterThan(guided.at({ x: 90, y: 148 }).tone)
  const job = drawExtension(guided, 'Hatching', 0.5, 1)!
  expect(job.gcode).not.toEqual(drawExtension(scan, 'Hatching', 0.5, 1)?.gcode)
  expect(job.paths.some(outside)).toBe(false)
  expect(job.paths.length).toBeLessThanOrEqual(150)
  expect(job.ink).toBeLessThanOrEqual(8000)
})
