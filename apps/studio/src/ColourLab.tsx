import { useEffect, useMemo, useState } from 'react'
import { wrap } from 'comlink'
import {
  colourGrid,
  components,
  type ColourLayer,
  type ColourStudy,
  type colourFields,
} from '@pentimento/engine'
import { Choice, Field, Section } from './controls'
import { Picture } from './Sheet'

const hints: Record<ColourLayer, string> = {
  'Colour vectors': 'Red moves right, green left, yellow up and blue down. Stronger colour moves farther.',
  'Palette vectors': 'The main colour variation moves the grid horizontally. The second moves it vertically.',
  Lightness: 'OKLab lightness. Lighter areas lift the grid farther.',
  Chroma: 'Distance from neutral grey. More saturated colours lift the grid farther.',
  'Axis a': 'Green lowers the grid. Red lifts it.',
  'Axis b': 'Blue lowers the grid. Yellow lifts it.',
  'Palette 1': 'The strongest colour variation in this painting, independent of lightness.',
  'Palette 2': 'The colour variation perpendicular to the first palette axis.',
  'Colour distance': 'OKLab distance between each local wash and its wider surroundings.',
  'Local contrast': 'Lightness difference between the local wash and its surroundings.',
  Structure: 'Fine pigment texture combined with changes across broader washes.',
}
export const colourLayers = Object.keys(hints) as ColourLayer[]
const scales = ['Fine', 'Medium', 'Broad'] as const
const views = ['Field', 'Grid', 'On wash'] as const

function fieldImage(study: ColourStudy, layer: ColourLayer) {
  const [a, b] = components(study, layer)
  const image = new ImageData(543, 768)
  const signed = layer.startsWith('Axis') || layer.startsWith('Palette')
  for (let i = 0; i < a.length; i++) {
    const strength = b ? Math.hypot(a[i], b[i]) : Math.abs(a[i])
    const hue = b ? Math.atan2(b[i], a[i]) : 0
    for (let c = 0; c < 3; c++) {
      const ink = b
        ? 115 + 110 * Math.cos(hue - (c * 2 * Math.PI) / 3)
        : signed
          ? (a[i] > 0 ? [183, 58, 18] : [18, 86, 170])[c]
          : 25
      image.data[i * 4 + c] = 255 + (ink - 255) * strength
    }
    image.data[i * 4 + 3] = 255
  }
  return image
}

export function useColourLab(painted: ImageData, active: boolean, maskClip?: string, drawingScale?: number) {
  const [scale, setScale] = useState<(typeof scales)[number]>('Medium')
  const [layer, setLayer] = useState<ColourLayer>('Colour vectors')
  const [view, setView] = useState<(typeof views)[number]>('On wash')
  const [amount, setAmount] = useState(5)
  const [pitch, setPitch] = useState(5)
  const [masked, setMasked] = useState(false)
  const requestedScale = drawingScale ?? scales.indexOf(scale)
  const needed = active || drawingScale !== undefined
  const [result, setResult] = useState<{
    image: ImageData
    scale: number
    study?: ColourStudy
    error?: string
  }>()
  const ready = result?.image === painted && result.scale === requestedScale ? result : undefined
  useEffect(() => {
    if (!needed || ready) return
    let current = true
    const worker = new Worker(new URL('./colour.worker.ts', import.meta.url), { type: 'module' })
    const api = wrap<typeof colourFields>(worker)
    function fail() {
      if (current)
        setResult({ image: painted, scale: requestedScale, error: 'Could not read the colour fields.' })
    }
    worker.onerror = fail
    api(painted.data, requestedScale).then((study) => {
      if (current) setResult({ image: painted, scale: requestedScale, study })
    }, fail)
    return () => {
      current = false
      worker.terminate()
    }
  }, [needed, ready, painted, requestedScale])
  const data = ready?.study
  const grid = useMemo(
    () => (active && data && view !== 'Field' ? colourGrid(data, layer, amount, pitch) : undefined),
    [active, data, layer, view, amount, pitch],
  )
  const field = useMemo(
    () => (active && data && view === 'Field' ? fieldImage(data, layer) : undefined),
    [active, data, layer, view],
  )
  const signed = layer.startsWith('Axis') || layer.startsWith('Palette')
  const preview = (
    <div
      className="perception-plane"
      style={{ clipPath: masked ? maskClip : undefined, background: 'white', overflow: 'hidden' }}
    >
      {field && <Picture image={field} label={layer + ' field'} />}
      {view === 'On wash' && <Picture image={painted} label="Reconstructed painting" />}
      {grid && (
        <svg
          className="plot-overlay"
          viewBox="0 0 210 297"
          aria-label="Deformed grid"
          fill="none"
          stroke="#18181a"
          strokeWidth=".24"
        >
          {grid.map((line, i) => (
            <polyline key={i} points={line.map((p) => p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' ')} />
          ))}
        </svg>
      )}
    </div>
  )
  const controls = (
    <>
      <Section title="Colour field">
        <div className="perception-layers">
          {colourLayers.map((name) => (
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
        <p className="mask-note">
          {hints[layer]}{' '}
          {data &&
            layer.startsWith('Palette') &&
            (data.explained
              ? Math.round(data.explained * 100) + '% of chromatic variance lies on axis 1.'
              : 'No measurable palette variation.')}
        </p>
      </Section>
      <Section title="Scale">
        <Choice label="Colour scale" options={scales} value={scale} onChange={setScale} />
      </Section>
      <Section title="Preview">
        <Choice label="Colour preview" options={views} value={view} onChange={setView} />
        {view === 'Field' ? (
          <p className="mask-note">
            {layer.endsWith('vectors')
              ? 'Hue shows direction. Saturation shows displacement.'
              : signed
                ? 'Blue is negative. Orange is positive.'
                : 'Darker areas have higher values.'}
          </p>
        ) : (
          <>
            <Field
              label="Displacement"
              min={-15}
              max={15}
              step={0.5}
              format={(v) => v.toFixed(1) + ' mm'}
              value={amount}
              onChange={setAmount}
            />
            <Field
              label="Grid spacing"
              min={2}
              max={14}
              step={1}
              format={(v) => v + ' mm'}
              value={pitch}
              onChange={setPitch}
            />
          </>
        )}
        {maskClip && (
          <label className="check">
            <input type="checkbox" checked={masked} onChange={(e) => setMasked(e.target.checked)} />
            Inside mask only
          </label>
        )}
        {!ready ? (
          <p role="status">Reading the palette…</p>
        ) : ready.error ? (
          <button className="text-button" onClick={() => setResult(undefined)}>
            {ready.error} Retry
          </button>
        ) : null}
      </Section>
    </>
  )
  return {
    controls,
    preview,
    data,
    error: ready?.error,
    retry: () => setResult(undefined),
    layer,
    scale,
    amount,
    pitch,
  }
}
