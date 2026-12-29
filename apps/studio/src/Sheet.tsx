import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { wrap } from 'comlink'
import type { Composition, PlotSettings } from '@pentimento/composition'
import { drawingLength, type Path } from '@pentimento/engine'
import { draw, type View } from '@pentimento/renderer'
import type { Artwork } from './useProposals'
import type { renderMap } from './map.worker'

export type Mode = 'hand' | 'compare' | 'together' | 'machine'
export type Reading = 'Light' | 'Edges' | 'Direction' | 'Field'
const readingView: Record<Reading, View | 'Intervention'> = {
  Light: 'Luminance', Edges: 'Gradient', Direction: 'Tangent', Field: 'Intervention',
}
const readingHint: Record<Reading, string> = {
  Light: 'Luminance, smoothed',
  Edges: 'Gradient strength',
  Direction: 'Hue = edge direction',
  Field: 'White draws · black protects',
}

/** Renders one analysis map in a worker. */
export function useReading(scan: Artwork, reading: Reading | null, config?: Composition) {
  const [map, setMap] = useState<ImageData>()
  const field = reading === 'Field' ? config : undefined
  useEffect(() => {
    setMap(undefined)
    if (!reading) return
    const worker = new Worker(new URL('./map.worker.ts', import.meta.url), { type: 'module' })
    let active = true
    const render = wrap<typeof renderMap>(worker)
    const view = readingView[reading]
    const result = view === 'Intervention'
      ? render({ view, features: scan.features, config: field! })
      : render({ view, scan })
    result.then(image => { if (active) setMap(image) }).finally(() => worker.terminate())
    return () => { active = false; worker.terminate() }
  }, [scan, reading, field])
  return map
}

export function Picture({ image, label }: { image?: ImageData; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!image) return
    const canvas = ref.current!
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.putImageData(image, 0, 0)
  }, [image])
  return <canvas ref={ref} aria-label={label} />
}

function lengths(paths: Path[]) {
  const each = paths.map(path => drawingLength([path]))
  return { each, total: each.reduce((a, b) => a + b, 0) }
}

/** The first `fraction` of the pen-down distance, in plotting order. */
function partial(paths: Path[], measure: ReturnType<typeof lengths>, fraction: number) {
  if (fraction >= 1) return paths
  let budget = measure.total * fraction
  const out: Path[] = []
  for (let i = 0; i < paths.length && budget > 0; i++) {
    const path = paths[i]
    if (measure.each[i] <= budget) { out.push(path); budget -= measure.each[i]; continue }
    const cut: Path = [path[0]]
    for (let j = 1; j < path.length && budget > 0; j++) {
      const a = path[j - 1], b = path[j]
      const d = Math.hypot(b.x - a.x, b.y - a.y)
      const t = Math.min(1, budget / (d || 1))
      cut.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      budget -= d
    }
    out.push(cut)
    break
  }
  return out
}

const fit = { zoom: 1, x: 0, y: 0 }

interface Props {
  scan: Artwork
  config: PlotSettings | Composition
  paths?: Path[]
  mode: Mode
  reading?: Reading | null
  opacity?: number
  progress?: number
  landscape?: boolean
  underlay?: ReactNode
  layerHint?: string
  overlay?: ReactNode
  tools?: ReactNode
  /** Show the millimetre scale and the plotter's drawing area. */
  measured?: boolean
  children?: ReactNode
}

/** Millimetre scale along the top and left edges of the A4 sheet, plus the plotter's drawing area. */
function Measure({ margin }: { margin: number }) {
  const ticks = (length: number, horizontal: boolean) => Array.from({ length: length / 5 + 1 }, (_, i) => {
    const at = i * 5, size = at % 50 === 0 ? 10 : at % 10 === 0 ? 6 : 3
    return horizontal
      ? <line key={at} x1={at} x2={at} y1={12 - size} y2={12} />
      : <line key={at} y1={at} y2={at} x1={12 - size} x2={12} />
  })
  return <div className="measure" aria-hidden="true">
    <svg className="ruler top" viewBox="-0.5 0 211 12" preserveAspectRatio="none">{ticks(210, true)}</svg>
    <svg className="ruler left" viewBox="0 -0.5 12 298" preserveAspectRatio="none">{ticks(297, false)}</svg>
    <span className="ruler-unit">mm</span>
    <div className="drawing-area" style={{
      inset: `${margin / 297 * 100}% ${margin / 210 * 100}%`,
    }} />
  </div>
}

export function Sheet({ scan, config, paths, mode, reading = null, opacity = 1, progress = 1, landscape, underlay, layerHint, overlay, tools, measured, children }: Props) {
  const [camera, setCamera] = useState(fit)
  const [split, setSplit] = useState(0.5)
  const [holding, setHolding] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const background = useRef<HTMLCanvasElement>(null)
  const lines = useRef<HTMLCanvasElement>(null)
  const map = useReading(scan, reading, 'generator' in config ? config : undefined)
  const measure = useMemo(() => lengths(paths ?? []), [paths])
  const shown: Mode = holding ? 'hand' : mode

  useEffect(() => {
    const image = reading && !holding ? map : scan.image
    if (!image) return
    const canvas = background.current!
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.putImageData(image, 0, 0)
  }, [scan, map, reading, holding])

  useEffect(() => {
    draw(lines.current!, scan.image, partial(paths ?? [], measure, progress), config.paper, config.pen.width, false)
  }, [scan, paths, measure, progress, config.paper, config.pen.width])

  // Hold Space anywhere outside a field to see the painting alone.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && e.target.closest('input, select, textarea, button, [role=slider]')
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e)) { e.preventDefault(); setHolding(true) } }
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setHolding(false) }
    const blur = () => setHolding(false)
    addEventListener('keydown', down)
    addEventListener('keyup', up)
    addEventListener('blur', blur)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', blur) }
  }, [])

  function zoomBy(factor: number, x = 0, y = 0) {
    setCamera(prev => {
      const zoom = Math.max(1, Math.min(12, prev.zoom * factor))
      if (zoom === 1) return fit
      const ratio = zoom / prev.zoom
      return { zoom, x: x + (prev.x - x) * ratio, y: y + (prev.y - y) * ratio }
    })
  }

  useEffect(() => {
    const node = viewport.current!
    function wheel(event: WheelEvent) {
      event.preventDefault()
      const rect = node.getBoundingClientRect()
      zoomBy(Math.exp(-event.deltaY * 0.002),
        event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [])

  function moveSplit(clientX: number) {
    const rect = paper.current!.getBoundingClientRect()
    setSplit(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)))
  }

  const scanOpacity = reading ? 1 : shown === 'machine' ? 0 : shown === 'together' ? opacity : 1
  const showLines = shown !== 'hand'
  const clip = shown === 'compare' ? `inset(0 0 0 ${split * 100}%)` : undefined
  const hint = holding ? 'Original' : reading ? readingHint[reading] : layerHint ?? 'Space: hand only'

  return <div className="sheet-stage">
    {children}
    <div className="viewport" ref={viewport}
      onDoubleClick={() => setCamera(fit)}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const { movementX, movementY } = e
        setCamera(c => ({ ...c, x: c.x + movementX, y: c.y + movementY }))
      }}>
      <div className="paper" ref={paper} data-mode={shown} data-landscape={landscape}
        style={{ transform: `translate(${camera.x}px,${camera.y}px) scale(${camera.zoom}) rotate(${landscape ? -90 : 0}deg)` }}>
        <canvas ref={background} width={scan.image.width} height={scan.image.height}
          aria-label="Artwork" style={{ opacity: scanOpacity }} />
        {showLines && underlay}
        <canvas ref={lines} aria-label="Machine lines" hidden={!showLines} style={{ clipPath: clip }} />
        {showLines && overlay}
        {shown === 'compare' && <>
          <span className="author-tag left">Hand</span>
          <span className="author-tag right">Both</span>
          <div className="wipe" style={{ left: split * 100 + '%' }}
            role="slider" tabIndex={0} aria-label="Compare position" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={Math.round(split * 100)} aria-valuetext={`${Math.round(split * 100)}% painting alone`}
            onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId) }}
            onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) { e.stopPropagation(); moveSplit(e.clientX) } }}
            onDoubleClick={e => e.stopPropagation()}
            onKeyDown={e => {
              const step = e.shiftKey ? 0.1 : 0.02
              if (e.key === 'ArrowLeft') setSplit(s => Math.max(0, s - step))
              else if (e.key === 'ArrowRight') setSplit(s => Math.min(1, s + step))
              else if (e.key === 'Home') setSplit(0)
              else if (e.key === 'End') setSplit(1)
              else return
              e.preventDefault()
            }}>
            <span />
          </div>
        </>}
        {measured && <Measure margin={config.paper.margin} />}
      </div>
    </div>
    <div className="sheet-foot">
      <p className="hint">{hint}</p>
      {tools}
      <div className="zoom" role="group" aria-label="Zoom">
        <button aria-label="Zoom out" onClick={() => zoomBy(0.8)}>−</button>
        <button className="zoom-level" title="Fit to view" onClick={() => setCamera(fit)}>{Math.round(camera.zoom * 100)}%</button>
        <button aria-label="Zoom in" onClick={() => zoomBy(1.25)}>+</button>
      </div>
    </div>
  </div>
}
