import { expect, test } from 'vitest'
import { proposal } from '@pentimento/composition'
import { generate, interventionGrid, sampleGrid, type Path } from './index'

// Two circular washes with dense cores and pale rims, separated by a 12 mm gap.
function washes() {
  const size = 420 * 594
  const features = new Float32Array(size * 2 + 2 * 65)
  let offset = size * 2
  for (const y of [92, 204]) {
    features[offset++] = 32
    for (let n = 0; n < 32; n++) {
      features[offset++] = 105 + Math.cos(n * Math.PI / 16) * 50
      features[offset++] = y + Math.sin(n * Math.PI / 16) * 50
    }
  }
  for (let i = 0; i < size; i++) {
    const radius = nearest(i % 420 / 2 + 0.25, Math.floor(i / 420) / 2 + 0.25)
    features[i] = radius < 30 ? 0.8 : radius < 50 ? 0.14 : 0
    features[size + i] = Math.max(0, radius - 50)
  }
  return { features, tangent: new Float32Array(8), width: 2, height: 2 }
}

function nearest(x: number, y: number) {
  return Math.hypot(x - 105, Math.abs(y - 148) - 56)
}

function ink(paths: Path[]) {
  let dark = 0, pale = 0, distant = 0
  for (const path of paths) {
    for (let j = 1; j < path.length; j++) {
      const a = path[j-1], b = path[j]
      const dx = b.x - a.x, dy = b.y - a.y
      const length = Math.hypot(dx, dy)
      const steps = Math.ceil(2 * length)
      for (let i = 0; i < steps; i++) {
        const f = (i + 0.5) / steps
        const r = nearest(a.x + dx*f, a.y + dy*f)
        if (r < 30) dark += length / steps
        else if (r < 50) pale += length / steps
        else if (r > 83) distant += length / steps
      }
    }
  }
  return { dark: dark / (2 * Math.PI * 900), pale: pale / (2 * Math.PI * 1600), distant }
}

for (const kind of ['tension', 'moire', 'loom'] as const) {
  test(kind + ' concentrates ink in pale washes and protects dark cores', () => {
    const scan = washes()
    const config = proposal(kind, 432)
    const original = ink(generate(scan, { ...config, spatialEnabled: false }))
    const result = ink(generate(scan, config))
    expect(result.pale).toBeGreaterThan(result.dark)
    expect(result.dark).toBeLessThan(original.dark)
    expect(result.distant).toBe(0)
  })
}

test('spatial controls change tone preference, ink protection and reach independently', () => {
  const { features } = washes()
  const config = proposal('loom', 432)
  const field = (changes = {}) => {
    const grid = interventionGrid(features, { ...config, ...changes })
    return (y: number) => sampleGrid(grid, { x: 105, y })
  }
  const defaults = field()
  expect(defaults(132)).toBeGreaterThan(defaults(148))
  expect(defaults(148)).toBeGreaterThan(defaults(25))
  expect(defaults(25)).toBeGreaterThan(defaults(92))
  expect(defaults(9)).toBe(0)
  expect(field({ reach: 60 })(9)).toBeGreaterThan(0)
  const inverse = field({ bias: -1, protection: 0 })
  expect(inverse(92)).toBeGreaterThan(inverse(132))
  expect(field({ protection: 0 })(92)).toBeGreaterThan(defaults(92))
})

for (const kind of ['counterweight', 'membranes'] as const) {
  test(kind + ' favors the pale rims over the dark cores', () => {
    const result = ink(generate(washes(), proposal(kind, 432)))
    expect(result.pale).toBeGreaterThan(result.dark)
  })
}

function crossings(paths: Path[]) {
  const side = ([a, b]: Path, p: Path[number]) =>
    (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
  let total = 0
  paths.forEach((p, i) => {
    for (let j = 0; j < i; j++) {
      const q = paths[j]
      if (side(p, q[0]) * side(p, q[1]) < 0 && side(q, p[0]) * side(q, p[1]) < 0) total++
    }
  })
  return total
}

test('Tension reduces strand crossings on the same scan and takes', () => {
  const scan = washes()
  let original = 0, reduced = 0
  for (let take = 1; take <= 12; take++) {
    const config = proposal('tension', take)
    if (config.generator.type !== 'tension') throw Error('Wrong generator')
    const paths = generate(scan, config)
    expect(paths.length).toBeGreaterThan(0)
    reduced += crossings(paths)
    config.generator.params.separation = 0
    original += crossings(generate(scan, config))
  }
  expect(reduced).toBeLessThan(original)
})

test('Resonance preserves inner echoes and reduces crossings between adjacent washes', () => {
  const scan = washes()
  const config = proposal('resonance', 432)
  if (config.generator.type !== 'resonance') throw Error('Wrong generator')
  const reduced = generate(scan, config)
  config.generator.params.separation = 0
  const original = generate(scan, config)
  for (const y of [92, 204]) {
    const inner = (paths: Path[]) => paths.find(path => path.every(p => Math.abs(p.y - y) < 54))
    expect(inner(reduced)).toBeDefined()
    expect(inner(reduced)).toEqual(inner(original))
  }
  // All crossings between these two washes are within the central band.
  const central = (paths: Path[]) => paths.flatMap(path =>
    path.slice(1).map((b, i) => [path[i], b])
      .filter(([a, b]) => a.y > 112 && a.y < 184 && b.y > 112 && b.y < 184))
  expect(crossings(central(original))).toBeGreaterThan(0)
  expect(crossings(central(reduced))).toBe(0)
})
