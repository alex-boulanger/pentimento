import { useEffect, useMemo, useState } from 'react'
import { wrap } from 'comlink'
import {
  watercolorLayers,
  type watercolorFields,
  type WatercolorLayer,
  type Watercolor,
  type Reserve,
} from '@pentimento/engine'
import { Section, Choice } from './controls'

const hints: Record<WatercolorLayer, string> = {
  Pigment: 'Relative pigment concentration, including faint local changes within a wash.',
  Diffusion: 'Estimated spread. Darker passages let pigment travel farther during the simulation.',
  Boundaries: 'Coherent changes in tone and colour slow the spread across wash edges.',
  Deposits: 'Narrow dark rims and pools where pigment collects.',
  Direction: 'Hue shows the direction along each edge. Faint colours mean the direction is uncertain.',
  'Chromatic variation': 'Colour changes, including transitions between washes of similar brightness.',
}

export function useWatercolor(
  painted: ImageData,
  areas: Reserve[],
  active: boolean,
  needed: boolean,
  draw: () => void,
) {
  const [layer, setLayer] = useState<WatercolorLayer>('Pigment')
  const [view, setView] = useState<'Sheet' | 'Mask' | 'Overlay'>('Sheet')
  const [result, setResult] = useState<{
    painted: ImageData
    areas: Reserve[]
    data?: Watercolor
    error?: string
  }>()
  const ready = result?.painted === painted && result.areas === areas ? result : undefined
  useEffect(() => {
    if (!needed || ready) return
    let current = true
    const worker = new Worker(new URL('./watercolor.worker.ts', import.meta.url), { type: 'module' })
    function fail() {
      if (current) setResult({ painted, areas, error: 'Could not analyse this wash.' })
    }
    worker.onerror = fail
    wrap<typeof watercolorFields>(worker)(painted.data, areas).then((data) => {
      if (current) setResult({ painted, areas, data })
    }, fail)
    return () => {
      current = false
      worker.terminate()
    }
  }, [painted, areas, needed, ready])
  const data = ready?.data
  const image = useMemo(() => {
    if (!active || !data) return
    const out = new ImageData(painted.width, painted.height)
    const { left, right, top, bottom } = data.bounds
    for (let i = 0; i < data.Pigment.length; i++) {
      const direction = layer === 'Direction'
      const x = (((i % painted.width) + 0.5) * 210) / painted.width,
        y = ((Math.floor(i / painted.width) + 0.5) * 297) / painted.height
      const strength =
        x < left || x > right || y < top || y > bottom ? 0 : direction ? data.Boundaries[i] : data[layer][i]
      for (let j = 0; j < 3; j++) {
        const color = direction ? 110 + 100 * Math.cos(2 * Math.PI * (data.Direction[i] - j / 3)) : 0
        out.data[4 * i + j] =
          (view === 'Overlay' ? painted.data[4 * i + j] : 255) * (1 - strength) + color * strength
      }
      out.data[4 * i + 3] = 255
    }
    return out
  }, [painted, active, data, view, layer])
  const retry = ready?.error && (
    <button className="text-button" onClick={() => setResult(undefined)}>
      {ready.error} Retry
    </button>
  )
  const controls = (
    <>
      <Section title="Watercolor fields">
        <div className="perception-layers">
          {watercolorLayers.map((name) => (
            <button
              key={name}
              className="text-button"
              aria-pressed={name === layer}
              onClick={() => setLayer(name)}
            >
              {name}
            </button>
          ))}
        </div>
        <p className="mask-note">{hints[layer]}</p>
        {layer === 'Direction' && (
          <div className="tangent-key" aria-label="Direction legend">
            {['—', '╲', '│', '╱', '—'].map((mark, i) => (
              <span key={i}>{mark}</span>
            ))}
          </div>
        )}
      </Section>
      <Section title="Display">
        <Choice
          label="Display"
          options={areas.length ? (['Sheet', 'Mask', 'Overlay'] as const) : (['Sheet', 'Overlay'] as const)}
          value={view}
          onChange={setView}
        />
        <p className="mask-note">
          {areas.length
            ? 'Contrast uses the whole painting and the selected areas with 12 mm of surrounding wash.'
            : 'Contrast uses the painted parts of the whole sheet.'}
        </p>
        {retry ?? (!data && <p role="status">Reading washes…</p>)}
      </Section>
      <div className="group">
        <button className="primary block" disabled={!data} onClick={draw}>
          Draw diffusion
        </button>
      </div>
    </>
  )
  return { data, image, layer, view, controls, retry, error: ready?.error }
}
