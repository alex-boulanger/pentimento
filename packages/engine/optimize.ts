import type { Path, Point } from './geometry'
import { travel } from './plot'

const origin = { x: 0, y: 0 }
const end = (p: Path) => p[p.length - 1]
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const closed = (p: Path) => same(p[0], end(p))

export function roundTrip(paths: Path[]) {
  return paths.length ? distance(origin, paths[0][0]) + travel(paths) + distance(end(paths.at(-1)!), origin) : 0
}

// Join only unambiguous end-to-end continuations. Keep junctions, rings,
// and even sub-millimetre gaps intact. Compare before rounding for export.
function join(paths: Path[]) {
  const key = (p: Point) => p.x + ',' + p.y
  const degree = new Map<string, number>()
  for (const path of paths) {
    for (const p of [path[0], end(path)]) degree.set(key(p), (degree.get(key(p)) ?? 0) + 1)
  }
  const remaining = paths.slice()
  const result: Path[] = []
  while (remaining.length) {
    let path = remaining.shift()!
    if (!closed(path)) {
      for (let side = 0; side < 2; side++) {
        while (!closed(path) && degree.get(key(end(path))) === 2) {
          const i = remaining.findIndex(p => same(p[0], end(path)) || same(end(p), end(path)))
          if (i < 0) break
          const [next] = remaining.splice(i, 1)
          path = path.concat((same(next[0], end(path)) ? next : next.slice().reverse()).slice(1))
        }
        path = path.slice().reverse()
      }
    }
    result.push(path)
  }
  return result
}

function nearest(paths: Path[]) {
  const remaining = paths.slice()
  const result: Path[] = []
  let from = origin
  while (remaining.length) {
    let best = Infinity, index = 0, reverse = false
    remaining.forEach((path, i) => {
      const first = distance(from, path[0]), last = distance(from, end(path))
      if (Math.min(first, last) < best) {
        best = Math.min(first, last)
        index = i
        reverse = last < first
      }
    })
    const [next] = remaining.splice(index, 1)
    result.push(reverse ? next.slice().reverse() : next)
    from = end(result.at(-1)!)
  }
  return result
}

// Reversing a run including every stroke in it changes only two travel legs.
function twoOpt(input: Path[]) {
  const paths = input.slice()
  for (let pass = 0; pass < 8; pass++) {
    let changed = false
    for (let i = 0; i < paths.length; i++) {
      const a = i ? end(paths[i-1]) : origin
      const first = paths[i][0]
      let best = 1e-6, stop = i
      for (let j = i; j < paths.length; j++) {
        const last = end(paths[j]), b = paths[j+1]?.[0] ?? origin
        const gain = distance(a, first) + distance(last, b) - distance(a, last) - distance(first, b)
        if (gain > best) { best = gain; stop = j }
      }
      if (best > 1e-6) {
        const reversed = paths.slice(i, stop + 1).reverse().map(path => path.slice().reverse())
        paths.splice(i, reversed.length, ...reversed)
        changed = true
      }
    }
    if (!changed) break
  }
  return paths
}

function seams(input: Path[]) {
  const paths = input.slice()
  paths.forEach((path, i) => {
    if (!closed(path)) return
    const a = i ? end(paths[i-1]) : origin
    const b = paths[i+1]?.[0] ?? origin
    let best = Infinity, start = 0
    path.forEach((p, j) => {
      const cost = distance(a, p) + distance(p, b)
      if (cost < best) { best = cost; start = j }
    })
    if (start) paths[i] = path.slice(start).concat(path.slice(1, start + 1))
  })
  return paths
}

export function optimize(paths: Path[], preserveOrder: boolean) {
  // Resonance arrives in wash order. Keep the sequence and arc directions.
  if (preserveOrder) return seams(paths)
  const joined = join(paths)
  const candidates = [paths, seams(twoOpt(joined)), seams(twoOpt(nearest(joined)))]
  return candidates.reduce((a, b) => roundTrip(b) <= roundTrip(a) ? b : a)
}
