import { useEffect, useRef } from 'react'
import {
  placementWeight,
  type brushStudy,
  type ExtensionAnalysis,
  type inferWash,
  type Path,
} from '@pentimento/engine'

export const layerHints = {
  Artwork: 'Hold Space for the original',
  Light: 'Smoothed scan brightness',
  Edges: 'Scan edge strength',
  Direction: 'Scan edge direction',
  Placement: 'Darker areas favour ink · orange dots mark accepted entries',
  Confidence: 'Darker areas show stronger agreement on direction',
  Gestures: 'Teal curves follow the paint · orange dots show where each gesture begins',
  Pigment: 'Darker areas predict denser pigment',
  Texture: 'Darker areas predict more texture',
  Flow: 'Dashes follow the inferred direction inside the mask',
  Boundary: 'Sampled colours · longer ticks indicate stronger direction',
  Wash: 'Darker areas show stronger inferred wash',
  Overlap: 'Orange marks show the extended stroke ends',
}
export type Layer = keyof typeof layerHints
export const sourceLayers = ['Light', 'Edges', 'Direction'] as const

interface Props {
  layer: Layer
  analysis: ExtensionAnalysis
  wash?: ReturnType<typeof inferWash>
  study?: ReturnType<typeof brushStudy>
  tails: Path[]
}

// Render the actual samples used for this take, in the sheet's mm space.
// This canvas only exists in Refine and never enters a plot job.
export function ExtensionLayer({ layer, analysis, wash, study, tails }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const { mask, frame, grid, cols, rows, arrivals } = analysis
    canvas.width = 1680
    canvas.height = 2376
    ctx.scale(8, 8)
    const a = mask.length / 2,
      b = mask.width / 2
    ctx.save()
    ctx.translate(mask.x, mask.y)
    ctx.rotate((mask.angle * Math.PI) / 180)
    ctx.beginPath()
    ctx.rect(-a, -b, 2 * a, 2 * b)
    if (layer === 'Overlap' || layer === 'Boundary' || layer === 'Gestures') {
      ctx.setLineDash([2, 1])
      ctx.strokeStyle = '#155f68'
      ctx.lineWidth = 0.3
      ctx.stroke()
    } else {
      ctx.clip()
      if (layer === 'Wash' && wash) {
        const height = wash.field.length / wash.cols
        const dx = wash.U(1) - wash.U(0),
          dy = wash.V(1) - wash.V(0)
        const low = wash.rank(0.02),
          span = wash.rank(0.98) - low
        for (let y = 0; y < height; y++)
          for (let x = 0; x < wash.cols; x++) {
            const value = (wash.field[y * wash.cols + x] - low) / span
            ctx.fillStyle = shade(value)
            ctx.fillRect(wash.U(x) - dx / 2, wash.V(y) - dy / 2, dx + 0.15, dy + 0.15)
          }
      } else if (layer === 'Flow') {
        ctx.fillStyle = '#f9f8f2'
        ctx.fill()
        ctx.strokeStyle = '#146773'
        ctx.lineWidth = 0.37
        for (let u = -a + 2; u < a; u += 4)
          for (let v = -b + 2; v < b; v += 4) {
            const theta = analysis.at(frame.point(u, v)).angle - (mask.angle * Math.PI) / 180
            const x = 1.5 * Math.cos(theta),
              y = 1.5 * Math.sin(theta)
            ctx.beginPath()
            ctx.moveTo(u - x, v - y)
            ctx.lineTo(u + x, v + y)
            ctx.stroke()
          }
      } else {
        const dx = (2 * a) / cols,
          dy = (2 * b) / rows
        grid.forEach((f, i) => {
          ctx.fillStyle = shade(
            layer === 'Placement' && study
              ? placementWeight(study.brush, f)
              : layer === 'Confidence'
                ? f.confidence
                : layer === 'Texture'
                  ? f.texture
                  : f.tone,
          )
          ctx.fillRect(
            -a + ((i % (cols + 1)) - 0.5) * dx,
            -b + (Math.floor(i / (cols + 1)) - 0.5) * dy,
            dx + 0.15,
            dy + 0.15,
          )
        })
      }
    }
    ctx.restore()
    if (layer === 'Gestures' && study) {
      ctx.strokeStyle = '#008f92'
      ctx.lineWidth = 0.65
      for (const path of study.spines) {
        ctx.beginPath()
        ctx.moveTo(path[0].x, path[0].y)
        for (const p of path) ctx.lineTo(p.x, p.y)
        ctx.stroke()
      }
    }
    if ((layer === 'Placement' || layer === 'Gestures') && study)
      for (const p of study.starts) {
        ctx.fillStyle = '#ff6100'
        ctx.strokeStyle = '#fff'
        ctx.lineWidth = 0.25
        ctx.beginPath()
        ctx.arc(p.x, p.y, 0.86, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
    if (layer === 'Boundary')
      for (const q of arrivals) {
        ctx.strokeStyle = '#103742'
        ctx.lineWidth = 0.32
        const d = q.confidence * 4
        ctx.beginPath()
        ctx.moveTo(q.x - q.dx * d, q.y - q.dy * d)
        ctx.lineTo(q.x + q.dx * d, q.y + q.dy * d)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(q.x, q.y, 0.86, 0, Math.PI * 2)
        ctx.fillStyle = 'rgb(' + q.colour.map((v) => 255 - v).join(',') + ')'
        ctx.fill()
        ctx.stroke()
      }
    if (layer === 'Overlap')
      for (const [p, q] of tails) {
        ctx.lineCap = 'round'
        ctx.strokeStyle = '#ef580a'
        ctx.lineWidth = 0.95
        ctx.beginPath()
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(q.x, q.y)
        ctx.stroke()
      }
  }, [layer, analysis, wash, study, tails])
  return <canvas aria-label={layer + ' layer'} ref={ref} />
}

function shade(value: number) {
  const v = 250 - 175 * Math.min(1, Math.max(0, value))
  return 'rgb(' + v + ',' + (v + 5) + ',' + (v + 5) + ')'
}
