import { outline } from './outline'
import type { Context, Params } from './generate'
import type { Path, Point } from './geometry'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function loom(c: Context, { bend, gaps }: Params<'loom'>) {
  const outlines = c.regions.slice(0, 6).map(outline).filter(o => o.size > 20)
  if (!outlines.length) return
  const centers: Path = []
  const patches = Math.min(4, Math.max(2, Math.round(3 * c.density)))
  const count = Math.max(3, Math.min(12, Math.round(8 * Math.sqrt(c.density)),
    Math.floor(c.maxStrokes / (patches * 3)), Math.floor(Math.sqrt(c.maxDrawingLength / (patches * 8)))))
  for (let k = 0; k < patches; k++) {
    const edge = outlines[k % outlines.length]
    const pitch = Math.min(5 * c.scale, edge.size * 0.45 / count)
    let start = 0, best = -Infinity
    for (let j = 0; j < 48; j++) {
      const s = c.random() * edge.size
      const { p, normal } = edge.frame(s)
      if (!c.inside(p)) continue
      const room = centers.every(q => distance(p, q) > pitch * count)
      const score = (room ? 1 : -2) + c.activity(p) + 0.4 * (c.activity(normal(6)) + c.activity(normal(-6))) +
        c.random() * c.variation
      if (score > best) { start = s; best = score }
    }
    if (best < 0) continue
    centers.push(edge.frame(start).p)
    const phase = c.random() * Math.PI * 2
    const half = count / 2
    function node(u: number, v: number) {
      const along = u * pitch + bend * c.influence * 0.35 * Math.sin(v / 3 + phase)
      const { normal } = edge.frame(start + along)
      return normal(v * pitch * 1.15 + bend * c.influence * Math.sin(u / 3 + phase))
    }
    for (const layer of [0, 1]) {
      const missing = c.random() * count
      for (let i = 0; i < count; i++) {
        if ((i - missing + count) % count < gaps * count) continue
        const fixed = i + 0.5 - half
        const span = half * Math.sqrt(1 - 0.8 * (fixed / half)**2)
        const steps = Math.ceil(2 * span * pitch)
        let path: Path = []
        for (let j = 0; j <= steps; j++) {
          const t = span * (2*j/steps - 1)
          const [u, v] = layer ? [fixed, t] : [t, fixed]
          const p = node(u, v)
          const crossing = t + half - 0.5
          const skip = Math.abs(crossing - Math.round(crossing)) < 0.16 &&
            (Math.round(crossing) + i + layer) % 4 === 0
          if (skip || !c.inside(p) || c.activity(p) < 0.12 ||
            (path.length && distance(path.at(-1)!, p) > 3)) {
            c.emit(path)
            path = []
          } else path.push(p)
        }
        c.emit(path)
      }
    }
  }
}
