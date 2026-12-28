import { threshold } from './spatial'
import type { Context, Params } from './generate'
import type { Path, Point } from './geometry'

function frame(angle: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle)
  return (x: number, y: number) => ({ x: 105 + x*cos - y*sin, y: 148.5 + x*sin + y*cos })
}

export function loom(c: Context, { bend, gaps }: Params<'loom'>) {
  const pitch = Math.max(1.6, 3.8 * c.scale / c.density)
  const radius = Math.ceil(184 / pitch)
  const phase = c.random() * 2 * Math.PI
  const project = frame(c.axis() * 0.25 + c.variation * 0.18 * Math.sin(phase))
  // Both thread families traverse the same deformed lattice.
  function node(i: number, j: number) {
    const x = i * pitch, y = j * pitch
    const p = project(x, y)
    const pull = bend * c.influence * (c.spatial ? c.activity(p) : c.pigment(p))
    return {
      point: project(x + pull * Math.sin(y / 16 + phase), y + pull * Math.cos(x / 21 - phase)),
      visible: c.inside(p) && (c.spatial || c.distance(p) < pitch * (2 + Math.sin(i / 4 + phase) + Math.cos(j / 5))),
    }
  }
  const threads = [-1, 1].map(() => Array.from({ length: 2 * radius + 1 }, () => c.random() >= gaps))
  const between = (a: Point, b: Point) => ({ x: a.x * 0.84 + b.x * 0.16, y: a.y * 0.84 + b.y * 0.16 })
  for (const layer of [0, 1]) {
    for (let i = -radius; i <= radius; i++) {
      if (!threads[layer][i + radius]) continue
      const cutoff = c.spatial ? threshold(i + radius + layer) : 0
      const at = (j: number) => layer ? node(i, j) : node(j, i)
      let path: Path = []
      for (let j = -radius; j <= radius; j++) {
        const { point, visible } = at(j)
        if (!visible || c.activity(point) < cutoff) {
          if (path.length) c.emit(path)
          path = []
        } else if ((i + j + layer) % 2 === 0 && threads[1 - layer][j + radius] &&
          (!c.spatial || c.activity(point) >= threshold(j + radius + 1 - layer))) {
          if (path.length) c.emit([...path, between(point, at(j - 1).point)])
          path = [between(point, at(j + 1).point)]
        } else path.push(point)
      }
      c.emit(path)
    }
  }
}
