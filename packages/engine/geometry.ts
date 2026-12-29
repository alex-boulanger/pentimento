export interface Point { x: number; y: number }
export type Path = Point[]
export interface Paper { width: number; height: number; margin: number }
export interface VectorField { sample(x: number, y: number): Point }

export function vectorField(data: Float32Array, width: number, height: number, paper: Paper): VectorField {
  if (data.length !== width * height * 2) throw new Error('Invalid vector field')
  return {
    sample(x, y) {
      const px = x / paper.width * (width - 1)
      const py = y / paper.height * (height - 1)
      const left = Math.floor(px)
      const top = Math.floor(py)
      const i = 2 * (top * width + left)
      const right = left < width - 1 ? 2 : 0
      const below = top < height - 1 ? 2 * width : 0
      const row = (j: number) => data[j] + (px - left) * (data[j + right] - data[j])
      const interpolate = (j: number) => row(j) + (py - top) * (row(j + below) - row(j))
      return { x: interpolate(i), y: interpolate(i + 1) }
    },
  }
}

interface Parameters { spacing: number; maxLength: number; threshold: number }

export function streamlines(field: VectorField, paper: Paper, params: Parameters, jitter = () => 0): Path[] {
  const { width, height, margin } = paper
  const { spacing, maxLength, threshold } = params
  const step = 0.25
  const paths: Path[] = []
  const columns = Math.ceil(width / spacing) + 1
  const occupied = new Set<number>()
  const cell = (p: Point) => Math.floor(p.y / spacing) * columns + Math.floor(p.x / spacing)
  const seeds = []
  for (let sy = margin; sy <= height - margin; sy += spacing) {
    for (let sx = margin; sx <= width - margin; sx += spacing) {
      const x = sx + jitter() * spacing, y = sy + jitter() * spacing
      if (x > width - margin || y > height - margin) continue
      const v = field.sample(x, y)
      const strength = Math.hypot(v.x, v.y)
      if (strength >= threshold) seeds.push({ x, y, strength })
    }
  }
  const minimum = Math.min(10, maxLength)
  for (const seed of seeds.sort((a, b) => b.strength - a.strength)) {
    if (occupied.has(cell(seed))) continue
    const cells = new Set([cell(seed)])
    const origin = { x: seed.x, y: seed.y }
    const halves = [1, -1].map(sign => ({
      sign, points: [origin], active: true, dx: 0, dy: 0,
    }))
    let length = 0
    while (length < maxLength - 1e-8 && halves.some(h => h.active)) {
      for (const h of halves) {
        if (!h.active || length >= maxLength - 1e-8) continue
        const p = h.points.at(-1)!
        const v = field.sample(p.x, p.y)
        const magnitude = Math.hypot(v.x, v.y)
        if (magnitude < threshold) { h.active = false; continue }
        const dx = h.sign * v.x / magnitude, dy = h.sign * v.y / magnitude
        const stride = Math.min(step, maxLength - length)
        const q = { x: p.x + dx * stride, y: p.y + dy * stride }
        if ((h.points.length > 1 && dx*h.dx + dy*h.dy < 0.6) ||
          q.x < margin || q.x > width - margin || q.y < margin || q.y > height - margin ||
          occupied.has(cell(q)) || (cell(p) !== cell(q) && cells.has(cell(q)))) {
          h.active = false
          continue
        }
        h.points.push(q)
        h.dx = dx
        h.dy = dy
        cells.add(cell(q))
        length += stride
      }
    }
    if (length + 1e-8 < minimum) continue
    paths.push([...halves[1].points.reverse(), ...halves[0].points.slice(1)])
    cells.forEach(key => occupied.add(key))
  }
  return paths.sort((a, b) => b.length - a.length)
}

export function svg(paths: Path[], paper: Paper, penWidth: number) {
  const { width, height } = paper
  const lines = paths.map(path => {
    const points = path.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(' ')
    return `<polyline points="${points}"/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}" fill="none" stroke="#151515" stroke-width="${penWidth}">\n${lines.join('\n')}\n</svg>`
}

export function drawingLength(paths: Path[]) {
  let total = 0
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      total += Math.hypot(path[i].x - path[i-1].x, path[i].y - path[i-1].y)
    }
  }
  return total
}
