import type { Composition } from '@pentimento/composition'
import type { Point } from './geometry'

const width = 420, height = 594
const size = width * height

export function sampleGrid(grid: Float32Array, p: Point, offset = 0) {
  const x = Math.max(0, Math.min(width - 1, p.x * 2 - 0.5))
  const y = Math.max(0, Math.min(height - 1, p.y * 2 - 0.5))
  const i = offset + Math.floor(y) * width + Math.floor(x)
  const row = (j: number) => grid[j] + (x % 1) * (grid[j + (x < width - 1 ? 1 : 0)] - grid[j])
  return row(i) + (y % 1) * (row(i + (y < height - 1 ? width : 0)) - row(i))
}

function smooth(value: number) {
  const v = Math.max(0, Math.min(1, value))
  return v * v * (3 - 2 * v)
}

// Compare against the darkest 2% of painted samples. A minimum reference
// keeps a pale painting from being treated as a sheet of dense black ink.
function reference(grid: Float32Array) {
  const histogram = new Uint32Array(256)
  let painted = 0
  for (let i = 0; i < size; i++) {
    if (grid[i] < 0.04) continue
    histogram[Math.round(grid[i] * 255)]++
    painted++
  }
  if (!painted) return 0.45
  let remaining = 0.02 * painted
  for (let i = 255; i > 115; i--) {
    remaining -= histogram[i]
    if (remaining <= 0) return i / 255
  }
  return 0.45
}

export function interventionGrid(features: Float32Array, config: Composition) {
  const { bias, protection, reach } = config
  const grid = new Float32Array(size)
  if (features.length <= 2 * size) return grid
  const peak = reference(features)
  for (let i = 0; i < size; i++) {
    const distance = features[size + i]
    if (distance >= reach) continue
    const ink = features[i]
    const dark = smooth((ink / peak - 0.18) / 0.78)
    const light = (0.72 + 0.28 * smooth(ink / 0.07)) * (1 - 0.97 * dark)
    const preference = bias >= 0 ? light : dark
    const tone = 1 + Math.abs(bias) * (preference - 1)
    // Local ridges in the distance map indicate gaps bounded by paint on both sides.
    let gap = 0
    if (distance > 1 && bias > 0) {
      const r = Math.round(distance)
      const x = i % width, y = Math.floor(i / width)
      const ridge = (stride: number) => {
        const neighbor = Math.max(features[size + i - stride], features[size + i + stride])
        return smooth((distance - neighbor) / (0.4 * distance))
      }
      if (x >= r && x + r < width) gap = ridge(r)
      if (y >= r && y + r < height) gap = Math.max(gap, ridge(r * width))
    }
    const falloff = 1 - smooth(distance / reach)
    const activity = tone + (1 - tone) * bias * gap
    grid[i] = activity * (1 - protection * dark) * falloff
  }
  return grid
}

// One threshold per stroke keeps thinning coherent along the length of a line.
export function threshold(index: number) {
  return 0.015 + 0.94 * ((index * 0.61803398875 + 0.13) % 1)
}
