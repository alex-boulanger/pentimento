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
  // Claim grid cells as we trace to avoid repeatedly following the same contour.
  const columns = Math.ceil(width / spacing)
  const occupied = new Set<number>()
  for (let sy = margin; sy <= height - margin; sy += spacing) {
    for (let sx = margin; sx <= width - margin; sx += spacing) {
      let x = sx + jitter() * spacing, y = sy + jitter() * spacing
      const path: Path = []
      const cells = new Set<number>()
      let previous = -1
      for (let length = 0; length <= maxLength; length += step) {
        if (x < margin || x > width - margin || y < margin || y > height - margin) break
        const cell = Math.floor(y / spacing) * columns + Math.floor(x / spacing)
        if (occupied.has(cell) || (cell !== previous && cells.has(cell))) break
        const v = field.sample(x, y)
        const magnitude = Math.hypot(v.x, v.y)
        if (magnitude < threshold) break
        path.push({ x, y })
        cells.add(cell)
        previous = cell
        x += step * v.x / magnitude
        y += step * v.y / magnitude
      }
      if (path.length >= 5) {
        paths.push(path)
        cells.forEach(cell => occupied.add(cell))
      }
    }
  }
  return paths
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
