import { useEffect, useRef, useState } from 'react'
import { wrap } from 'comlink'
import { registry, type Composition } from '@pentimento/composition'
import type { Path } from '@pentimento/engine'
import { draw, views, type View } from '@pentimento/renderer'
import type { Artwork } from './useProposals'
import type { renderMap } from './map.worker'

const fit = { zoom: 1, x: 0, y: 0 }
type Layer = View | 'Intervention'
const hints: Partial<Record<Layer, string>> = {
  Intervention: 'White favors drawing · Black protects the paper and pigment',
  Luminance: 'Brightness after Gaussian smoothing',
  Gradient: 'Brighter areas have stronger edges',
  Tangent: 'Direction clockwise from red (→) · brightness shows edge strength',
}

export function Preview({ scan, paths, config }: { scan: Artwork; paths?: Path[]; config: Composition }) {
  const [view, setView] = useState<Layer>('Composite')
  const [opacity, setOpacity] = useState(60)
  const [compare, setCompare] = useState(false)
  const [camera, setCamera] = useState(fit)
  const [map, setMap] = useState<ImageData>()
  const viewport = useRef<HTMLDivElement>(null)
  const background = useRef<HTMLCanvasElement>(null)
  const lines = useRef<HTMLCanvasElement>(null)
  const enabled = registry[config.generator.type].supportsSpatial && config.spatialEnabled
  const layer = view === 'Intervention' && !enabled ? 'Composite' : view
  const mode = compare ? 'Scan' : layer
  const isMap = !!hints[layer]
  const layers: Layer[] = enabled ? [...views, 'Intervention'] : [...views]
  const response = layer === 'Intervention' ? config : undefined

  useEffect(() => {
    setMap(undefined)
    if (!isMap) return
    const worker = new Worker(new URL('./map.worker.ts', import.meta.url), { type: 'module' })
    let active = true
    const render = wrap<typeof renderMap>(worker)
    const result = layer === 'Intervention'
      ? render({ view: layer, features: scan.features, config })
      : render({ view: layer, scan })
    result.then(image => {
      if (active) setMap(image)
      worker.terminate()
    })
    return () => { active = false; worker.terminate() }
  }, [scan, layer, isMap, response])

  useEffect(() => {
    const image = (compare || !isMap) ? scan.image : map
    if (image) {
      const canvas = background.current!
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d')!.putImageData(image, 0, 0)
    }
  }, [scan, map, compare, isMap])

  useEffect(() => {
    draw(lines.current!, scan.image, paths ?? [], config.paper, config.pen.width, false)
  }, [scan, paths, config])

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

  return <>
    <nav className="tools flex-wrap" aria-label="Preview layers">
      {layers.map(name => <button key={name} aria-pressed={name === mode}
        onClick={() => setView(name)}>{name}</button>)}
    </nav>
    <div className="viewport" ref={viewport}
      onDoubleClick={() => setCamera(fit)}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const { movementX, movementY } = e
        setCamera(c => ({ ...c, x: c.x + movementX, y: c.y + movementY }))
      }}>
      <div className="paper" style={{ transform: `translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})` }}>
        <canvas ref={background} width={scan.image.width} height={scan.image.height}
          aria-label="Artwork" style={{ opacity: mode === 'Paths' ? 0 : mode === 'Composite' ? opacity / 100 : 1 }} />
        <canvas ref={lines} aria-label="Streamlines" hidden={mode !== 'Paths' && mode !== 'Composite'} />
      </div>
    </div>
    <p className="text-center text-xs py-2">{hints[mode] ?? 'Scroll to zoom · Drag to pan · Double-click to fit'}</p>
    <div className="tools flex-wrap">
      <button aria-label="Zoom out" onClick={() => zoomBy(0.8)}>−</button>
      <output>{Math.round(camera.zoom * 100)}%</output>
      <button aria-label="Zoom in" onClick={() => zoomBy(1.25)}>+</button>
      <button onClick={() => setCamera(fit)}>Fit</button>
      <button className="touch-none select-none" onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId)
        setCompare(true)
      }} onLostPointerCapture={() => setCompare(false)} onBlur={() => setCompare(false)}
        onKeyDown={e => { if (e.key === ' ') setCompare(true) }}
        onKeyUp={() => setCompare(false)}>Hold for original</button>
      {layer === 'Composite' && <label className="flex items-center gap-2">Scan opacity
        <input type="range" className="w-24" value={opacity} onChange={e => setOpacity(+e.target.value)} />
        <output>{opacity}%</output>
      </label>}
    </div>
  </>
}
