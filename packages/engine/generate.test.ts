import { expect, test } from 'vitest'
import { kinds, proposal } from '@pentimento/composition'
import { drawingLength, generate, svg, travel, type Analysis } from './index'

function study(): Analysis {
  const size = 420 * 594
  const features = new Float32Array(size * 2 + 18)
  features.set([4, 25, 30, 80, 30, 80, 100, 25, 100,
    4, 110, 150, 175, 150, 175, 225, 110, 225], size * 2)
  features.fill(0.65, 420 * 60, 420 * 200)
  for (let i = 0; i < size; i++) {
    const x = i % 420 / 2, y = Math.floor(i / 420) / 2
    features[size + i] = Math.max(0, Math.hypot(x - 100, y - 100) - 60)
  }
  return { width: 2, height: 2, features, tangent: new Float32Array([0,1, 0,1, 0,1, 0,1]) }
}

for (const kind of kinds) {
  test(kind + ' repeats exactly and stays inside the drawing area', () => {
    const data = study()
    const config = proposal(kind, 42)
    const paths = generate(data, config)
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.every(path => path.length >= 2 && path.every(({ x, y }) =>
      x >= config.paper.margin && x <= 210 - config.paper.margin && y >= config.paper.margin && y <= 297 - config.paper.margin))).toBe(true)
    const first = JSON.stringify(paths)
    expect(JSON.stringify(generate(data, config)) === first).toBe(true)
    expect(JSON.stringify(generate(data, proposal(kind, 43))) !== first).toBe(true)
    if (kind === 'tension') expect(paths.every(p => p.length === 2)).toBe(true)
    if (kind === 'tension' || kind === 'moire') expect(travel(paths)).toBeLessThan(drawingLength(paths) / 3)
    if (kind === 'sedimentation') expect(paths.some(p => p.length > 40)).toBe(true)
    expect(paths.length).toBeLessThanOrEqual(150)
    expect(drawingLength(paths)).toBeLessThanOrEqual(8000)
    expect(paths.every(p => drawingLength([p]) >= (kind === 'streamlines' ? 10 : 5) - 1e-8)).toBe(true)
    if (kind === 'moire') expect(paths.some(p => p.length >= 5)).toBe(true)
    if (kind === 'loom') expect(paths.some(p => drawingLength([p]) > 15)).toBe(true)
    if (kind === 'counterweight') expect(paths).toHaveLength(21)
    if (kind === 'membranes') {
      const edges = paths.flatMap(path => path.slice(1).map((b, i) =>
        [path[i], b].map(p => [p.x.toFixed(3), p.y.toFixed(3)].join(',')).sort().join('/')))
      expect(new Set(edges).size).toBe(edges.length)
    }
    if (kind === 'resonance') expect(paths.some(p => p[0] === p.at(-1))).toBe(true)
  })
}

test('blank paper produces no marks across the gallery', () => {
  const data = study()
  data.features = new Float32Array(2 * 420 * 594)
  data.tangent.fill(0)
  for (const kind of kinds) expect(generate(data, proposal(kind, 9))).toEqual([])
})

test('generator and common parameter bounds are validated before execution', () => {
  const config = proposal('membranes', 1)
  expect(() => generate(study(), { ...config, take: 0 })).toThrow()
  if (config.generator.type !== 'membranes') throw Error('Unexpected generator')
  config.generator.params.count = 13
  expect(() => generate(study(), config)).toThrow()
})

test('washes reaching the sheet edges still support anchors inside the margins', () => {
  const data = study()
  data.features = data.features.slice(0, 420 * 594 * 2 + 9)
  data.features.set([4, 0, 0, 210, 0, 210, 297, 0, 297], 420 * 594 * 2)
  expect(generate(data, proposal('tension', 42)).length).toBeGreaterThan(0)
})

for (const kind of kinds) {
  test(kind + ' enforces physical limits after SVG rounding', () => {
    const data = study()
    for (const [take, budget, limit, density, margin, width] of [
      [2, 200, 10, 2, 50, 1], [71, 8000, 150, 1.5, 1, 0.2], [11, 25000, 500, 0.25, 12, 0.05],
    ]) {
      const config = proposal(kind, take)
      Object.assign(config, { maxStrokes: limit, maxDrawingLength: budget, density })
      config.paper.margin = margin
      config.pen.width = width
      const paths = generate(data, config)
      const exported = svg(paths, config.paper, width)
      const lines = [...exported.matchAll(/points="([^"]+)"/g)].map(([, line]) =>
        line.split(' ').map(pair => {
          const [x, y] = pair.split(',').map(Number)
          return { x, y }
        }))
      expect(lines.length).toBeLessThanOrEqual(limit)
      expect(drawingLength(lines)).toBeLessThanOrEqual(budget)
      expect(lines.flat().every(p => p.x >= margin && p.x <= 210-margin && p.y >= margin && p.y <= 297-margin)).toBe(true)
    }
  })
}

test('Counterweight exports complete forms within the pen-down budget at extreme settings', () => {
  const data = study()
  for (const budget of [200, 8000, 25000]) {
    const config = proposal('counterweight', 1)
    config.maxDrawingLength = budget
    config.scale = 2
    config.paper.margin = 50
    const { generator } = config
    if (generator.type !== 'counterweight') throw Error('Wrong generator')
    generator.params.count = 12
    generator.params.repetition = 24
    const paths = generate(data, config)
    expect(paths.length).toBeGreaterThanOrEqual(12)
    expect(paths.length).toBeLessThanOrEqual(config.maxStrokes)
    expect(paths.every(p => p[0].x === p.at(-1)!.x && p[0].y === p.at(-1)!.y)).toBe(true)
    const exported = svg(paths, config.paper, config.pen.width)
    const lines = [...exported.matchAll(/points="([^"]+)"/g)].map(([, line]) =>
      line.split(' ').map(pair => {
        const [x, y] = pair.split(',').map(Number)
        return { x, y }
      }))
    expect(lines.length).toBe(paths.length)
    expect(drawingLength(lines)).toBeLessThanOrEqual(budget)
    expect(lines.flat().every(p => p.x >= 50 && p.x <= 160 && p.y >= 50 && p.y <= 247)).toBe(true)
  }
})

test('Moiré preserves curved lines within the SVG budget at high density', () => {
  const config = proposal('moire', 1)
  if (config.generator.type !== 'moire') throw Error('Wrong generator')
  config.generator.params.zones = 4
  config.density = 2
  config.scale = 2
  for (const budget of [200, 3000, 8000, 25000]) {
    config.maxDrawingLength = budget
    const paths = generate(study(), config)
    expect(paths.length).toBeGreaterThan(1)
    expect(paths.length).toBeLessThanOrEqual(config.maxStrokes)
    const exported = svg(paths, config.paper, config.pen.width)
    const lines = [...exported.matchAll(/points="([^"]+)"/g)].map(([, line]) =>
      line.split(' ').map(pair => {
        const [x, y] = pair.split(',').map(Number)
        return { x, y }
      }))
    expect(drawingLength(lines)).toBeLessThanOrEqual(budget)
  }
})

test('Resonance leaves source boundaries open after distortion on all four sides and corners', () => {
  const data = study()
  const config = proposal('resonance', 42)
  if (config.generator.type !== 'resonance') throw Error('Wrong generator')
  config.influence = 0.3
  config.generator.params.distortion = 0
  for (const separation of [0, 0.65]) {
    config.generator.params.separation = separation
    for (const vertical of [true, false]) {
      for (const far of [true, false]) {
        for (const corner of [true, false]) {
          const points = [[0.25, corner ? 0.25 : 66], [160, corner ? 0.25 : 66], [152, 86],
            [170, 104], [140, 115], [167, 130], [160, 144], [0.25, 144]]
          const coords = points.flatMap(([x,y]) => {
            const u = far ? (vertical ? 210 : 297) - x : x
            return vertical ? [u, y] : [y, u]
          })
          data.features = new Float32Array(2*420*594 + coords.length + 1)
          data.features.set([points.length, ...coords], 2*420*594)
          const paths = generate(data, config)
          expect(paths.length).toBeGreaterThan(0)
          expect(paths.every(p => p[0] !== p.at(-1))).toBe(true)
          expect(paths.flat().some(p => {
            const x = vertical ? p.x : p.y, y = vertical ? p.y : p.x
            const d = far ? (vertical ? 210 : 297) - x : x
            return d < 65 && Math.abs(y - (corner ? 72 : 105)) < 8
          })).toBe(false)
        }
      }
    }
  }
})

test('Resonance plots two bands of three rings per wash in sequence', () => {
  const config = proposal('resonance', 21)
  if (config.generator.type !== 'resonance') throw Error('Wrong generator')
  config.influence = 1
  Object.assign(config.generator.params, { distortion: 0, separation: 0 })
  const paths = generate(study(), config)
  expect(paths).toHaveLength(12)
  expect(paths.slice(0, 6).flat().every(p => p.y < 130)).toBe(true)
  expect(paths.slice(6).flat().every(p => p.y > 130)).toBe(true)
  const radii = paths.slice(0, 6).map(([p]) => Math.hypot(p.x - 52.5, p.y - 65))
  expect(radii[1] - radii[0]).toBeCloseTo(1.5)
  expect(radii[3] - radii[2]).toBeCloseTo(6)
})

test('Streamlines follows the same physical gradient at preview and production scale', () => {
  const data = study()
  const config = proposal('streamlines', 42)
  for (const height of [768, 3072]) {
    const tangent = new Float32Array(2 * height * 2)
    for (let i = 1; i < tangent.length; i += 2) tangent[i] = 0.004 * 768 / height
    expect(generate({ ...data, height, tangent }, config).length).toBeGreaterThan(0)
  }
})
