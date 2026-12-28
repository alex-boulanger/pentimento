import { expect, test } from 'vitest'
import { kinds, proposal } from '@pentimento/composition'
import { drawingLength, generate, svg, type Analysis } from './index'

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
    if (kind === 'sedimentation') expect(paths.some(p => p.length > 40)).toBe(true)
    if (kind === 'moire') expect(paths.every(p => p.length >= 5) && paths.length <= 288).toBe(true)
    if (kind === 'loom') expect(paths.length).toBeGreaterThan(100)
    if (kind === 'counterweight') expect(paths.length).toBeGreaterThanOrEqual(30)
    if (kind === 'membranes') expect(paths.length).toBeGreaterThanOrEqual(30)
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

test('original geometry remains reproducible', () => {
  const data = study()
  // Path count and total micrometers measured before adding spatial response.
  const baseline = {
    tension: [102, 12411657], sedimentation: [51, 5017291],
    loom: [630, 5097807], resonance: [31, 7562572],
    streamlines: [448, 16485250],
  }
  for (const kind of Object.keys(baseline) as (keyof typeof baseline)[]) {
    // Original effective PRNG seed for this fixture before Take became the seed.
    const config = proposal(kind, 1457685754)
    config.paper.margin = 10
    if (config.generator.type === 'tension' || config.generator.type === 'resonance') config.generator.params.separation = 0
    const paths = generate(data, { ...config, spatialEnabled: false })
    const length = paths.reduce((sum, path) => sum + path.slice(1).reduce((s, p, i) =>
      s + Math.hypot(p.x - path[i].x, p.y - path[i].y), 0), 0)
    expect([paths.length, Math.round(length * 1000)]).toEqual(baseline[kind])
    if (['sedimentation', 'resonance', 'streamlines'].includes(kind)) {
      expect(generate(data, config)).toEqual(paths)
    }
  }
})

for (const kind of ['counterweight', 'membranes'] as const) {
  test(kind + ' exports complete forms within the pen-down budget at extreme settings', () => {
    const data = study()
    for (const budget of [200, 8000, 25000]) {
      const config = proposal(kind, 1)
      config.maxDrawingLength = budget
      config.scale = 2
      config.paper.margin = 50
      const { generator } = config
      if (generator.type !== 'counterweight' && generator.type !== 'membranes') throw Error('Wrong generator')
      generator.params.count = 12
      generator.params.repetition = 24
      const paths = generate(data, config)
      expect(paths.length).toBeGreaterThanOrEqual(12)
      expect(paths.length).toBeLessThanOrEqual(288)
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
}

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
    expect(paths.length).toBeLessThanOrEqual(288)
    const exported = svg(paths, config.paper, config.pen.width)
    const lines = [...exported.matchAll(/points="([^"]+)"/g)].map(([, line]) =>
      line.split(' ').map(pair => {
        const [x, y] = pair.split(',').map(Number)
        return { x, y }
      }))
    expect(drawingLength(lines)).toBeLessThanOrEqual(budget)
  }
})
