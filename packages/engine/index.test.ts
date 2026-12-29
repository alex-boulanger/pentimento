import { expect, test } from 'vitest'
import { streamlines, svg, vectorField } from './index'

const paper = { width: 210, height: 297, margin: 10 }
const params = { spacing: 10, maxLength: 24, threshold: 0.01 }

test('samples bilinearly in millimeters', () => {
  const field = vectorField(new Float32Array([0,0, 1,0, 0,1, 1,1]), 2, 2, paper)
  expect(field.sample(105, 148.5)).toEqual({ x: 0.5, y: 0.5 })
  expect(field.sample(210, 297)).toEqual({ x: 1, y: 1 })
})

test('flat scans produce no intervention', () => {
  expect(streamlines({ sample: () => ({ x: 0, y: 0 }) }, paper, params)).toEqual([])
})

test('tracing respects margins and length, and produces repeatable vector exports', () => {
  const field = { sample: () => ({ x: 1, y: 0 }) }
  const paths = streamlines(field, paper, params)
  expect(paths[0].at(-1)).toEqual({ x: 34, y: 10 })
  expect(paths.flat().every(p => p.x >= 10 && p.x <= 200 && p.y >= 10 && p.y <= 287)).toBe(true)
  const output = svg(paths, paper, 0.2)
  expect(output).toContain('width="210mm" height="297mm" viewBox="0 0 210 297"')
  expect(output).not.toContain('<image')
  expect(output).toEqual(svg(streamlines(field, paper, params), paper, 0.2))
})

test('interrupted gradients leave no short marks unless explicitly requested', () => {
  const field = { sample: (x: number) => ({ x: x % 10 <= 4 ? 1 : 0, y: 0 }) }
  expect(streamlines(field, paper, params)).toEqual([])
  expect(streamlines(field, paper, { ...params, maxLength: 3 }).length).toBeGreaterThan(0)
})

test('strong seeds grow in both directions and stop at reversals', () => {
  const field = { sample: (x: number) => ({ x: x === 100 ? 2 : x > 105 ? -1 : 1, y: 0 }) }
  const [first] = streamlines(field, paper, params)
  expect(first[0].x).toBeLessThan(95)
  expect(first.at(-1)!.x).toBeGreaterThan(100)
  expect(first.at(-1)!.x).toBeLessThanOrEqual(105.25)
})
