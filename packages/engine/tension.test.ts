import { expect, test } from 'vitest'
import { fitStrand } from './tension'
import type { Point } from './geometry'

const left = (y: number) => 40 + 5 * Math.sin(y / 3)
const right = (y: number) => 130 + 7 * Math.cos(y / 5)
const wash = {
  inside: (p: Point) => p.x >= 10 && p.x <= 200 && p.y >= 10 && p.y <= 287,
  distance: ({ x, y }: Point) => Math.max(0, left(y) - x + 0.25, x - right(y) + 0.25),
}

test('both ends of a parallel bundle follow irregular paint boundaries', () => {
  for (let y = 50; y <= 75; y++) {
    const a = { x: 40, y }, b = { x: 130, y }
    expect(fitStrand(wash, a, b, 0)).toEqual([a, b])
    for (const amount of [0.5, 1]) {
      const [start, end] = fitStrand(wash, a, b, amount)
      expect(start.x).toBeCloseTo(a.x + amount * (left(y) - a.x), 2)
      expect(end.x).toBeCloseTo(b.x + amount * (right(y) - b.x), 2)
      expect([start.y, end.y]).toEqual([y, y])
    }
  }
})

test('diagonal strands retain their direction and ignore distant edges', () => {
  const a = { x: 43, y: 50 }, b = { x: 175, y: 160 }
  const [start, end] = fitStrand(wash, a, b, 1)
  expect(start.x).toBeCloseTo(left(start.y), 2)
  expect((end.y - start.y) / (end.x - start.x)).toBeCloseTo((b.y - a.y) / (b.x - a.x))
  expect(end).toEqual(b)
})

test('a crossing beyond the paper margin leaves the endpoint in place', () => {
  const a = { x: 12, y: 50 }, b = { x: 80, y: 50 }
  const field = { ...wash, distance: (p: Point) => Math.max(0, 8 - p.x) }
  expect(fitStrand(field, a, b, 1)).toEqual([a, b])
})
