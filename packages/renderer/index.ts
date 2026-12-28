import type { Paper, Path } from '@pentimento/engine'

export function draw(canvas: HTMLCanvasElement, image: ImageData, paths: Path[],
                     paper: Paper, penWidth: number, showScan: boolean) {
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')!
  if (showScan) ctx.putImageData(image, 0, 0)
  ctx.scale(image.width / paper.width, image.height / paper.height)
  ctx.strokeStyle = '#151515'
  ctx.lineWidth = penWidth
  ctx.beginPath()
  for (const path of paths) {
    ctx.moveTo(path[0].x, path[0].y)
    for (const p of path) ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()
}

export type Scan = { image: ImageData; tangent: Float32Array; luminance: Uint8Array }
export const views = ['Composite', 'Scan', 'Paths', 'Luminance', 'Gradient', 'Tangent'] as const
export type View = typeof views[number]

// Hue advances clockwise from right (red). Brightness encodes gradient strength.
export function analysisMap(scan: Scan, view: View): ImageData {
  const { image, luminance, tangent } = scan
  if (view === 'Scan' || view === 'Composite' || view === 'Paths') return image
  const map = new ImageData(image.width, image.height)
  const pixels = map.data
  for (let i = 0; i < luminance.length; i++) {
    const x = tangent[2 * i], y = tangent[2 * i + 1]
    const value = view === 'Luminance' ? luminance[i] : 255 * Math.min(1, 12 * Math.sqrt(x*x + y*y))
    const offset = 4 * i
    if (view === 'Tangent') {
      const hue = Math.atan2(y, x) * 3 / Math.PI + 6
      for (let c = 0; c < 3; c++) {
        const k = (hue + 6 - 2 * c) % 6
        pixels[offset + c] = value * Math.max(0, Math.min(1, Math.abs(k - 3) - 1))
      }
    } else {
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = value
    }
    pixels[offset + 3] = 255
  }
  return map
}
