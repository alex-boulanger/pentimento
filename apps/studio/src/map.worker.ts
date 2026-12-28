import { expose, transfer } from 'comlink'
import type { Composition } from '@pentimento/composition'
import { interventionGrid } from '@pentimento/engine'
import { analysisMap, type Scan, type View } from '@pentimento/renderer'

type Request = { view: View; scan: Scan } |
  { view: 'Intervention'; features: Float32Array; config: Composition }

export function renderMap(request: Request) {
  if (request.view !== 'Intervention') {
    const map = analysisMap(request.scan, request.view)
    return transfer(map, [map.data.buffer])
  }
  const { config, features } = request
  const grid = interventionGrid(features, config)
  const map = new ImageData(420, 594)
  const margin = 2 * config.paper.margin
  for (let i = 0; i < grid.length; i++) {
    const x = i % map.width, y = Math.floor(i / map.width)
    const inset = Math.min(x, y, map.width - 1 - x, map.height - 1 - y)
    const value = inset < margin ? 0 : grid[i] * 255
    map.data.fill(value, i * 4, i * 4 + 3)
    map.data[4 * i + 3] = 255
  }
  return transfer(map, [map.data.buffer])
}
expose(renderMap)
