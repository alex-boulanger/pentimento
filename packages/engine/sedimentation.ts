import type { Context, Params } from './generate'
import { drawingLength, type Path, type Point } from './geometry'

// A grid edge has a unique integer key shared by both neighboring cells.
// Joining these crossings produces continuous pen strokes through merging bands.
export function contours(field: Float32Array, width: number, level: number) {
  const edges = new Map<number, number[]>()
  function link(a: number, b: number) {
    for (const [from, to] of [[a, b], [b, a]]) {
      const row = edges.get(from)
      if (row) row.push(to)
      else edges.set(from, [to])
    }
  }
  for (let i = 0; i < field.length - width; i++) {
    if (i % width === width - 1) continue
    const a = field[i] < level, b = field[i + 1] < level
    const d = field[i + width] < level, e = field[i + width + 1] < level
    if (a === b && a === d && a === e) continue
    const crossings = []
    if (a !== b) crossings.push(i * 2)
    if (b !== e) crossings.push((i + 1) * 2 + 1)
    if (d !== e) crossings.push((i + width) * 2)
    if (a !== d) crossings.push(i * 2 + 1)
    link(crossings[0], crossings[1])
    if (crossings.length === 4) link(crossings[2], crossings[3])
  }
  function point(edge: number): Point {
    const i = edge >> 1
    const vertical = edge % 2
    const t = (level - field[i]) / (field[i + (vertical ? width : 1)] - field[i])
    return { x: i % width + (vertical ? 0 : t), y: Math.floor(i / width) + (vertical ? t : 0) }
  }
  const lines: Path[] = []
  // Trace open chains first, then closed loops.
  for (const degree of [1, 2]) {
    for (const [start, neighbors] of edges) {
      if (neighbors.length !== degree) continue
      const line: Path = []
      let previous = -1, current = start
      while (edges.has(current)) {
        line.push(point(current))
        const next = edges.get(current)!.find(n => n !== previous)
        edges.delete(current)
        if (next === undefined) break
        previous = current
        current = next
        if (current === start) line.push(line[0])
      }
      lines.push(line)
    }
  }
  return lines
}

export function sedimentation(c: Context, { depth, gaps }: Params<'sedimentation'>) {
  const width = c.paper.width + 1
  const field = new Float32Array(width * (c.paper.height + 1))
  const phase = c.random() * Math.PI * 2
  const wave = (x: number, y: number) =>
    Math.sin(x / (15 * c.scale) + phase) * Math.cos(y / (21 * c.scale) - phase)
  for (let i = 0; i < field.length; i++) {
    const x = i % width, y = Math.floor(i / width)
    const p = { x, y }
    const distance = c.distance(p)
    field[i] = distance * (1 + c.variation * 0.32 * wave(x, y) + c.influence * c.pigment(p))
  }
  const layers: Path[][] = []
  let level = 0.6
  while (level < depth * c.scale) {
    for (const line of contours(field, width, level)) {
      const segments: Path[] = []
      let segment: Path = []
      for (const p of line) {
        const keep = wave(p.x, p.y) + 0.25 * Math.sin(level * 0.4 + p.y / 8 + phase)
        if (keep >= gaps * 2 - 1.3) segment.push(p)
        else if (segment.length) {
          segments.push(segment)
          segment = []
        }
      }
      if (segment.length) segments.push(segment)
      if (segments.length > 1 && segments[0][0] === segments.at(-1)!.at(-1)) {
        segments[0] = [...segments.pop()!, ...segments[0].slice(1)]
      }
      for (const run of segments) c.emit(run)
    }
    layers.push(c.paths.splice(0).filter(p => drawingLength([p]) >= 5))
    level += (0.65 + 0.045 * level + c.random() * 0.3 * c.variation) / c.density
  }
  const all = layers.flat()
  const ratio = Math.min(1, c.maxStrokes / all.length, c.maxDrawingLength / drawingLength(all))
  const count = Math.max(1, Math.floor(layers.length * ratio))
  for (let i = 0; i < count; i++) c.paths.push(...layers[Math.floor(i * layers.length / count)])
}
