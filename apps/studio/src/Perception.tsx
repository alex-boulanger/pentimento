import { useColourLab, colourLayers } from './ColourLab'
import { useId, useEffect, useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { wrap } from 'comlink'
import { paintPrediction } from './LaMa'
import type { ExtensionStage } from './Extension'
import { PlotPreview } from './Plot'
import { saveDrawing } from './desktop'
import {
  analogBands,
  defaultMix,
  mixAnalog,
  drawingLength,
  drawingMethods,
  geometries,
  components,
  type Geometry,
  type ColourLayer,
  deformations,
  type Deformation,
  type Experiment,
  type drawStudy,
  reserveAxes,
  sutureSettings,
  type Reserve,
} from '@pentimento/engine'
import { Choice, Field, Section } from './controls'
import { Picture, Sheet } from './Sheet'
import type { Artwork } from './useProposals'

const mm = (v: number) => v.toFixed(1) + ' mm'
const hints = {
  Edges: 'Changes in lightness and colour. Darker marks show stronger transitions.',
  Persistent: 'Boundaries that remain visible from fine detail to broad washes.',
  Lightness: 'Changes in brightness, independent of colour.',
  Colour: 'Changes in colour, even where brightness stays constant.',
  Ridges: 'Centres of narrow dark deposits. Compare them with the two edges of the same mark.',
  Direction: 'Hue follows the tangent to each edge. Faint colours indicate weaker edges.',
  Intensity: 'Estimated pigment darkness relative to the lightest areas of the sheet.',
}
type Layer = keyof typeof hints
const scales = ['Fine', 'Medium', 'Broad'] as const
const views = ['Sheet', 'Mask', 'Overlay'] as const
const width = 543,
  height = 768,
  size = width * height
const channels = { Edges: 0, Lightness: 1, Colour: 2, Ridges: 3, Direction: 0 }

async function measure(image: ImageData) {
  const result = await invoke<ArrayBuffer>('analyze', image.data.buffer as ArrayBuffer, {
    headers: { 'x-settings': JSON.stringify({ perception: true }) },
  })
  if (result.byteLength !== 17 * size) throw Error('Incomplete perception data.')
  return new Uint8Array(result)
}

// Three sets of five planes plus persistence and sheet intensity.
// Changing the view never reruns inference or changes the normalization.
function render(
  source: ImageData,
  maps: Uint8Array,
  layer: Layer,
  scale: number,
  sensitivity: number,
  overlay: boolean,
) {
  const first = scale * 5
  const offset = size * (layer === 'Persistent' ? 15 : layer === 'Intensity' ? 16 : first + channels[layer])
  const result = new ImageData(width, height)
  const gain = 2 ** ((sensitivity - 50) / 24)
  const levels = Uint8ClampedArray.from(
    { length: 256 },
    (_, i) => 255 * Math.min(1, Math.max(0, ((i / 255) * gain - 0.025) / 0.975)) ** 0.72,
  )
  for (let i = 0; i < size; i++) {
    const weight = levels[maps[offset + i]] / 255
    const hue = layer === 'Direction' ? (maps[size * (first + 4) + i] * 2 * Math.PI) / 255 : 0
    for (let c = 0; c < 3; c++) {
      const ink = layer === 'Direction' ? 105 + 100 * Math.cos(hue - (c * 2 * Math.PI) / 3) : 0
      const paper = overlay ? source.data[4 * i + c] : 255
      result.data[4 * i + c] = paper * (1 - weight) + ink * weight
    }
    result.data[4 * i + 3] = 255
  }
  return result
}

interface Props {
  allowance: number
  file: string
  scan: Artwork
  mask?: Reserve
  ink?: Reserve
  prediction?: ImageData
  step: ExtensionStage
  setStep(step: ExtensionStage): void
}

export function Perception({ allowance, file, scan, mask, ink, prediction, step, setStep }: Props) {
  const [analysis, setAnalysis] = useState<'Readings' | 'Colour lab' | 'Analog noise'>('Readings')
  const [layer, setLayer] = useState<Layer>('Edges')
  const [scale, setScale] = useState<(typeof scales)[number]>('Medium')
  const [view, setView] = useState<(typeof views)[number]>('Sheet')
  const [source, setSource] = useState<'Original' | 'Reconstruction' | 'Analysis' | 'Drawing'>('Drawing')
  const [sensitivity, setSensitivity] = useState(50)
  const [maps, setMaps] = useState<Uint8Array>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const painted = useMemo(() => {
    const reconstruction = document.createElement('canvas')
    reconstruction.width = scan.image.width
    reconstruction.height = scan.image.height
    const context = reconstruction.getContext('2d')!
    context.putImageData(scan.image, 0, 0)
    if (mask && prediction) paintPrediction(context, prediction, mask)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(reconstruction, 0, 0, width, height)
    return ctx.getImageData(0, 0, width, height)
  }, [scan, mask, prediction])
  useEffect(() => {
    let active = true
    setMaps(undefined)
    setError('')
    measure(painted).then(
      (result) => {
        if (active) setMaps(result)
      },
      (e) => {
        if (active) setError(String(e))
      },
    )
    return () => {
      active = false
    }
  }, [painted, attempt])

  const index = scales.indexOf(scale)
  const [method, setMethod] = useState<Experiment>('Relief')
  const [deformation, setDeformation] = useState<Deformation>('Height')
  const mode = method === 'Relief' ? deformation : method
  const [amounts, setAmounts] = useState({
    Height: 18,
    Current: 65,
    Gravity: 75,
    Vortex: 75,
    Orbit: 65,
    Displacement: 5,
    Refraction: 55,
  })
  const [angle, setAngle] = useState(0)
  const [offsets, setOffsets] = useState<Record<string, number>>({})
  const [spacing, setSpacing] = useState(1.4)
  const [horizontal, setHorizontal] = useState(0)
  const [smoothing, setSmoothing] = useState(2)
  const [noise, setNoise] = useState(25)
  const [overlap, setOverlap] = useState(0)
  const [showWash, setShowWash] = useState(false)
  const [highlight, setHighlight] = useState(true)
  const [area, setArea] = useState<'Mask' | 'Sheet'>('Mask')
  const drawing = source === 'Drawing'
  const clipId = useId().replace(/:/g, '')
  const areas = [mask, ink].filter((m): m is Reserve => !!m)
  const whole = areas.length === 0
  const polygons = areas.map((m) => {
    const { rotate } = reserveAxes(m.angle)
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) => {
      const { x, y } = rotate((u * m.length) / 2, (v * m.width) / 2)
      return [(m.x + x) / 210, (m.y + y) / 297]
    })
  })
  const maskClip = whole
    ? undefined
    : areas.length === 2
      ? 'url(#' + clipId + ')'
      : 'polygon(' + polygons[0].map(([x, y]) => x * 100 + '% ' + y * 100 + '%').join(',') + ')'
  const labActive = source === 'Analysis' && analysis === 'Colour lab'
  const chromatic = method === 'Displacement' || method === 'Refraction'
  const [geometry, setGeometry] = useState<Geometry>('Grid')
  const [field, setField] = useState<ColourLayer>('Colour vectors')
  const [colourScale, setColourScale] = useState<typeof scale>('Medium')
  const [colourAngle, setColourAngle] = useState(0)
  const [pitch, setPitch] = useState(5)
  const propagation = ['Adaptive', 'Interference', 'Waves', 'Rays'] as const
  const [waveMode, setWaveMode] = useState<(typeof propagation)[number]>('Adaptive')
  const offsetKey = method === 'Refraction' ? waveMode : method === 'Displacement' ? geometry : mode
  const offset = offsets[offsetKey] ?? 0
  const [mix, setMix] = useState(defaultMix)
  const [adaptation, setAdaptation] = useState(80)
  const [heightMix, setHeightMix] = useState(false)
  const [gridMix, setGridMix] = useState(false)
  const [band, setBand] = useState<'Mix' | 'Macro' | 'Medium' | 'Micro'>('Mix')
  const analogActive = source === 'Analysis' && analysis === 'Analog noise'
  const adaptive = method === 'Refraction' && (waveMode === 'Adaptive' || waveMode === 'Interference')
  const useField =
    (method === 'Refraction' && waveMode === 'Adaptive') || (method === 'Displacement' && gridMix)
  const usesMix = adaptive || useField || (mode === 'Height' && heightMix)
  const needsColour = chromatic && !useField
  const bands = useMemo(() => maps && analogBands(maps), [maps])
  const mixed = useMemo(() => bands && mixAnalog(bands, mix), [bands, mix])
  const analogImage = useMemo(() => {
    if (!analogActive || !mixed || !bands) return
    const values = band === 'Mix' ? mixed.field : bands[band]
    const img = new ImageData(width, height)
    for (let i = 0; i < size; i++) {
      const v = values[i]
      const strength = Math.min(1, Math.abs(v) * (band === 'Medium' || band === 'Micro' ? 3 : 1))
      for (let j = 0; j < 3; j++)
        img.data[4 * i + j] = 255 - strength * (v < 0 ? [50, 160, 230] : [230, 210, 185])[j]
      img.data[4 * i + 3] = 255
    }
    return img
  }, [mixed, bands, band, analogActive])
  const mixer = (
    <Section title="Analog noise">
      {(['Macro', 'Medium', 'Micro'] as const).map((key) => (
        <Field
          key={key}
          label={key}
          min={0}
          max={100}
          step={1}
          value={mix[key]}
          format={(v) => v + '%'}
          onChange={(v) => setMix({ ...mix, [key]: v })}
        />
      ))}
      {!analogActive && (
        <button
          className="text-button"
          onClick={() => {
            setAnalysis('Analog noise')
            setSource('Analysis')
            setBand('Mix')
          }}
        >
          Inspect mix
        </button>
      )}
      <button className="text-button" onClick={() => setMix(defaultMix)}>
        Reset mix
      </button>
    </Section>
  )
  const [wavelength, setWavelength] = useState(42)
  const [carry, setCarry] = useState(50)
  const [rayPitch, setRayPitch] = useState(1.8)
  const lab = useColourLab(
    painted,
    labActive,
    maskClip,
    drawing && needsColour ? scales.indexOf(colourScale) : undefined,
  )
  const planes = useMemo(
    () =>
      useField && mixed
        ? ([mixed.field] as const)
        : needsColour && lab.data
          ? components(lab.data, adaptive ? 'Palette vectors' : field)
          : undefined,
    [useField, mixed, needsColour, lab.data, field, adaptive],
  )
  function drawGrid() {
    setGridMix(false)
    setOffsets((prev) => ({ ...prev, Grid: 0 }))
    setField(lab.layer)
    setColourScale(lab.scale)
    setPitch(lab.pitch)
    setAmounts({ ...amounts, Displacement: lab.amount })
    setColourAngle(0)
    setGeometry('Grid')
    setArea('Mask')
    setMethod('Displacement')
    setSource('Drawing')
  }
  const amount = amounts[mode]
  const request = useMemo(
    () => ({
      method,
      deformation,
      amount: amount / (mode === 'Height' ? 60 : mode === 'Displacement' ? 15 : 100),
      scale: index,
      allowance,
      angle: chromatic ? colourAngle : angle,
      spacing: method === 'Displacement' ? pitch : method === 'Refraction' ? rayPitch : spacing,
      geometry,
      wavelength: waveMode === 'Rays' ? 0 : wavelength,
      heightField: mode === 'Height' && heightMix ? mixed?.field : undefined,
      response:
        adaptive && mixed
          ? {
              activity: mixed.activity,
              adaptation: adaptation / 100,
              interference: waveMode === 'Interference',
            }
          : undefined,
      carry: carry === 200 ? Infinity : carry,
      planes,
      offset,
      horizontal,
      smoothing,
      noise: noise / 100,
      overlap,
    }),
    [
      method,
      chromatic,
      heightMix,
      mixed,
      adaptive,
      adaptation,
      waveMode,
      wavelength,
      carry,
      geometry,
      planes,
      pitch,
      rayPitch,
      colourAngle,
      deformation,
      mode,
      amount,
      index,
      allowance,
      angle,
      spacing,
      offset,
      horizontal,
      smoothing,
      noise,
      overlap,
    ],
  )
  const [result, setResult] = useState<{
    request: typeof request
    maps: Uint8Array
    data?: ReturnType<typeof drawStudy>
    error?: string
  }>()
  const ready = result?.request === request && result.maps === maps ? result : undefined
  useEffect(() => {
    if (!drawing || !maps || ready || (chromatic && !planes)) return
    let worker: Worker | undefined,
      active = true
    const timer = setTimeout(async () => {
      try {
        worker = new Worker(new URL('./study.worker.ts', import.meta.url), { type: 'module' })
        const api = wrap<typeof drawStudy>(worker)
        const failed = new Promise<never>((_, reject) => {
          worker!.onerror = () => reject(Error('Drawing worker unavailable.'))
        })
        const data = await Promise.race([api(maps, mask, request, ink), failed])
        if (active) setResult({ maps, request, data })
      } catch (e) {
        if (active) setResult({ maps, request, error: String(e) })
      } finally {
        worker?.terminate()
      }
    }, 100)
    return () => {
      active = false
      clearTimeout(timer)
      worker?.terminate()
    }
  }, [drawing, maps, mask, ink, request, ready, chromatic, planes])
  const tails = ready?.data?.tails ?? []
  const job = ready?.data?.job
  const paths = area === 'Sheet' ? ready?.data?.sheet : job?.paths
  const study = useMemo(
    () => maps && render(painted, maps, layer, index, sensitivity, view === 'Overlay'),
    [painted, maps, layer, index, sensitivity, view],
  )
  const region = whole ? 'Whole sheet' : areas.length === 2 ? 'Both masks' : mask ? 'Reserve' : 'Paint mask'
  const origin = mask ? 'LaMa' : 'Original scan'
  const image =
    source === 'Reconstruction' || (drawing && mask && showWash)
      ? painted
      : source === 'Analysis'
        ? analogActive
          ? analogImage
          : study
        : undefined
  if (step === 'Plot' && job)
    return (
      <PlotPreview
        scan={scan}
        file={file}
        title={method}
        detail={
          region + (tails.length ? ' · ' + tails.length + ' ends on paint · up to ' + overlap + ' mm' : '')
        }
        config={sutureSettings}
        job={job}
        back={
          <button className="back" onClick={() => setStep('Draw')}>
            Back
          </button>
        }
        onSave={(job, format) =>
          saveDrawing(
            job,
            sutureSettings,
            format,
            'pentimento-' + (mask ? 'lama' : 'scan') + '-' + method.toLowerCase(),
          )
        }
      />
    )
  const scaled = layer !== 'Intensity' && layer !== 'Persistent'
  return (
    <div className="scan-stage perception">
      {areas.length === 2 && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <defs>
            <clipPath id={clipId} clipPathUnits="objectBoundingBox">
              {polygons.map((poly, i) => (
                <polygon key={i} points={poly.map((p) => p.join(',')).join(' ')} />
              ))}
            </clipPath>
          </defs>
        </svg>
      )}
      <Sheet
        scan={scan}
        config={sutureSettings}
        mode={drawing && (area === 'Sheet' || (!mask && showWash)) ? 'machine' : 'together'}
        overlay={
          drawing &&
          paths && (
            <svg
              className="plot-overlay"
              viewBox="0 0 210 297"
              aria-label="Pen drawing"
              fill="none"
              stroke="#151515"
              strokeWidth={sutureSettings.pen.width}
            >
              {paths.map((line, i) => (
                <polyline key={i} points={line.map((p) => p.x + ',' + p.y).join(' ')} />
              ))}
              {area === 'Mask' &&
                highlight &&
                tails.map((line, i) => (
                  <polyline
                    key={'tail' + i}
                    stroke="#db531c"
                    strokeWidth=".45"
                    points={line.map((p) => p.x + ',' + p.y).join(' ')}
                  />
                ))}
            </svg>
          )
        }
        layerHint="Hold Space for the scan · Double-click to fit"
        underlay={
          labActive
            ? lab.preview
            : image && (
                <div
                  className="perception-plane"
                  style={{
                    opacity: drawing ? 0.7 : 1,
                    clipPath:
                      source === 'Analysis' && !analogActive && view === 'Mask' ? maskClip : undefined,
                  }}
                >
                  <Picture
                    image={image}
                    label={
                      analogActive
                        ? 'Analog noise study'
                        : source === 'Analysis'
                          ? layer + ' study'
                          : 'Reconstructed painting'
                    }
                  />
                </div>
              )
        }
      >
        <div className="sheet-bar">
          <button className="text-button" onClick={() => setStep('Mask')}>
            Edit mask
          </button>
          <Choice
            label="Source"
            options={
              mask
                ? (['Original', 'Reconstruction', 'Analysis', 'Drawing'] as const)
                : (['Original', 'Analysis', 'Drawing'] as const)
            }
            value={source}
            onChange={setSource}
          />
        </div>
      </Sheet>
      <aside className="inspector">
        <div className="inspector-body">
          <header className="inspector-head">
            <h1>{drawing ? method : 'Perception'}</h1>
            <span>{origin + (drawing ? ' · 0.2 mm pen' : ' · Preview only')}</span>
          </header>
          {error ? (
            <div className="lede" role="alert">
              {error}{' '}
              <button className="text-button" onClick={() => setAttempt((n) => n + 1)}>
                Retry
              </button>
            </div>
          ) : !maps ? (
            <p className="lede" role="status">
              Reading the artwork…
            </p>
          ) : drawing ? (
            <>
              <Section title="Drawing">
                <Choice label="Experiment" options={drawingMethods} value={method} onChange={setMethod} />
                {method === 'Relief' && (
                  <Choice
                    label="Deformation"
                    options={deformations}
                    value={deformation}
                    onChange={setDeformation}
                  />
                )}
                {chromatic && (
                  <>
                    {method === 'Refraction' && (
                      <Choice
                        label="Propagation"
                        options={propagation}
                        value={waveMode}
                        onChange={setWaveMode}
                      />
                    )}
                    <p className="mask-note">
                      {method === 'Displacement'
                        ? 'Move each point using the colour at its original position.'
                        : waveMode === 'Adaptive'
                          ? 'The mix drives the waves. Folds tighten over deposits and open across soft washes.'
                          : waveMode === 'Interference'
                            ? 'Two palette axes launch separate waves. The mix controls their strength and local wavelength.'
                            : waveMode === 'Waves'
                              ? 'Colour changes launch ripples that spread across neighbouring lines.'
                              : 'Bend parallel rays as they cross changes in the field. Each bend carries forward.'}
                    </p>
                    {method === 'Displacement' && (
                      <label className="field">
                        Geometry
                        <select value={geometry} onChange={(e) => setGeometry(e.target.value as Geometry)}>
                          {geometries.map((g) => (
                            <option key={g}>{g}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {method === 'Displacement' && (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={gridMix}
                          onChange={(e) => setGridMix(e.target.checked)}
                        />
                        Use analog noise
                      </label>
                    )}
                    {needsColour && !adaptive && (
                      <label className="field">
                        Colour field
                        <select value={field} onChange={(e) => setField(e.target.value as ColourLayer)}>
                          {colourLayers.map((name) => (
                            <option key={name}>{name}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
                {mode !== 'Displacement' && mode !== 'Refraction' && (
                  <p className="mask-note">
                    {
                      {
                        Vortex: 'Bend the flow along changes in pigment. Angle sets the incoming direction.',
                        Orbit:
                          'Start with concentric rings. Dark washes push them outward and pale washes pull them inward.',
                        Height:
                          'Lift or invert the folds around the local wash. Horizontal shift moves darker areas along the lines.',
                        Current:
                          'Blend the direction of painted edges with the changing intensity of the wash.',
                        Gravity:
                          'Pull parallel lines toward darker washes. Broader scales draw in lines from farther away.',
                      }[mode]
                    }
                  </p>
                )}
                <Field
                  label={
                    {
                      Height: 'Height',
                      Current: 'Bend',
                      Gravity: 'Pull',
                      Vortex: 'Swirl',
                      Orbit: 'Distortion',
                      Displacement: 'Displacement',
                      Refraction: waveMode === 'Rays' ? 'Bending' : 'Amplitude',
                    }[mode]
                  }
                  min={
                    mode === 'Height' ? -60 : mode === 'Displacement' ? -15 : mode === 'Refraction' ? -100 : 0
                  }
                  max={mode === 'Height' ? 60 : mode === 'Displacement' ? 15 : 100}
                  step={mode === 'Displacement' ? 0.5 : 1}
                  value={amount}
                  format={(v) => v + (mode === 'Height' || mode === 'Displacement' ? ' mm' : '%')}
                  onChange={(v) => setAmounts({ ...amounts, [mode]: v })}
                />
                {method === 'Refraction' && waveMode !== 'Rays' && (
                  <Field
                    label="Wavelength"
                    min={12}
                    max={100}
                    step={1}
                    value={wavelength}
                    format={mm}
                    onChange={setWavelength}
                  />
                )}
                {adaptive && (
                  <Field
                    label="Adaptation"
                    min={0}
                    max={100}
                    step={1}
                    value={adaptation}
                    format={(v) => v + '%'}
                    onChange={setAdaptation}
                  />
                )}
                {method === 'Refraction' && (
                  <Field
                    label="Carry"
                    min={5}
                    max={200}
                    step={5}
                    value={carry}
                    format={(v) => (v === 200 ? 'Full' : v + ' mm')}
                    onChange={setCarry}
                  />
                )}
                {mode === 'Current' && (
                  <Field
                    label="Wash influence"
                    min={0}
                    max={100}
                    step={1}
                    value={noise}
                    format={(v) => v + '%'}
                    onChange={setNoise}
                  />
                )}
                {mode === 'Height' && (
                  <>
                    <Field
                      label="Horizontal shift"
                      min={-10}
                      max={10}
                      step={0.1}
                      value={horizontal}
                      format={mm}
                      onChange={setHorizontal}
                    />
                    <Field
                      label="Smoothing"
                      min={0}
                      max={8}
                      step={0.5}
                      value={smoothing}
                      format={mm}
                      onChange={setSmoothing}
                    />
                  </>
                )}
                {method !== 'Orbit' && !(method === 'Displacement' && geometry === 'Circles') && (
                  <Field
                    label="Angle"
                    min={chromatic ? -180 : -90}
                    max={chromatic ? 180 : 90}
                    step={1}
                    value={chromatic ? colourAngle : angle}
                    format={(v) => v + '°'}
                    onChange={chromatic ? setColourAngle : setAngle}
                  />
                )}
                <Field
                  label="Spacing"
                  min={method === 'Displacement' ? 1 : 0.5}
                  max={chromatic ? 14 : 5}
                  step={0.1}
                  value={request.spacing}
                  format={mm}
                  onChange={
                    method === 'Displacement' ? setPitch : method === 'Refraction' ? setRayPitch : setSpacing
                  }
                />
                <Field
                  label="Offset"
                  min={-10}
                  max={10}
                  step={0.1}
                  value={offset}
                  format={mm}
                  onChange={(v) => setOffsets((prev) => ({ ...prev, [offsetKey]: v }))}
                />
                {mode === 'Height' && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={heightMix}
                      onChange={(e) => setHeightMix(e.target.checked)}
                    />
                    Use analog noise
                  </label>
                )}
              </Section>
              {usesMix && mixer}
              {mode !== 'Height' && !useField && (
                <Section title={chromatic ? 'Smoothing' : 'Scale'}>
                  <Choice
                    label="Scale"
                    options={scales}
                    value={chromatic ? colourScale : scale}
                    onChange={chromatic ? setColourScale : setScale}
                  />
                  {needsColour && lab.error && (
                    <button className="text-button" onClick={lab.retry}>
                      {lab.error} Retry
                    </button>
                  )}
                </Section>
              )}
              <Section title="Preview">
                {!whole && (
                  <Choice
                    label="Drawing area"
                    options={['Mask', 'Sheet'] as const}
                    value={area}
                    onChange={setArea}
                  />
                )}
                {mask ? (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={showWash}
                      onChange={(e) => setShowWash(e.target.checked)}
                    />
                    Show reconstruction under ink
                  </label>
                ) : (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={showWash}
                      onChange={(e) => setShowWash(e.target.checked)}
                    />
                    Ink only
                  </label>
                )}
                <p className="mask-note">
                  {whole
                    ? 'Whole sheet · Ink can land anywhere inside the paper margin.'
                    : area === 'Sheet'
                      ? 'Whole sheet study · Preview only'
                      : overlap
                        ? 'The strongest crossings follow paint beyond the reserve. Nearby strokes compete for space.'
                        : region + ' · ' + allowance.toFixed(1) + ' mm registration allowance'}
                </p>
                {mask && area === 'Mask' && (
                  <>
                    <Field
                      label="Smart overlap"
                      min={0}
                      max={8}
                      step={0.5}
                      value={overlap}
                      format={(v) => (v ? v.toFixed(1) + ' mm' : 'Off')}
                      onChange={setOverlap}
                    />
                    {overlap > 0 && (
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={highlight}
                          onChange={(e) => setHighlight(e.target.checked)}
                        />
                        Highlight ends on paint ({tails.length})
                      </label>
                    )}
                  </>
                )}
              </Section>
            </>
          ) : (
            <>
              <Choice
                label="Analysis tools"
                options={['Readings', 'Colour lab', 'Analog noise'] as const}
                value={analysis}
                onChange={(v) => {
                  setAnalysis(v)
                  setSource('Analysis')
                }}
              />
              {analogActive ? (
                <>
                  <Section title="Field">
                    <Choice
                      label="Analog layer"
                      options={['Mix', 'Macro', 'Medium', 'Micro'] as const}
                      value={band}
                      onChange={setBand}
                    />
                    <p className="mask-note">
                      Macro follows broad washes. Medium isolates transitions. Micro picks up fine deposits.
                      Blue marks positive detail and orange marks negative detail.
                    </p>
                    <p className="mask-note">
                      The three sliders change the mix shared by drawings. Individual layers show the source
                      before mixing.
                    </p>
                  </Section>
                  {mixer}
                  <div className="group">
                    <button
                      className="primary block"
                      onClick={() => {
                        setMethod('Refraction')
                        setWaveMode('Adaptive')
                        setSource('Drawing')
                      }}
                    >
                      Draw adaptive waves
                    </button>
                  </div>
                </>
              ) : labActive ? (
                <>
                  {lab.controls}
                  <div className="group">
                    <button className="primary block" disabled={!lab.data} onClick={drawGrid}>
                      Draw this grid
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Section title="Reading">
                    <div className="perception-layers">
                      {(Object.keys(hints) as Layer[]).map((name) => (
                        <button
                          key={name}
                          className="text-button"
                          aria-pressed={layer === name}
                          onClick={() => {
                            setLayer(name)
                            setSource('Analysis')
                          }}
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
                  {scaled && (
                    <Section title="Scale" aside={<span>{[0.5, 1.5, 4][index]} mm</span>}>
                      <Choice
                        label="Scale"
                        options={scales}
                        value={scale}
                        onChange={(v) => {
                          setScale(v)
                          setSource('Analysis')
                        }}
                      />
                    </Section>
                  )}
                  <Section title="Display">
                    <Choice
                      label="Display"
                      options={whole ? (['Sheet', 'Overlay'] as const) : views}
                      value={view}
                      onChange={(v) => {
                        setView(v)
                        setSource('Analysis')
                      }}
                    />
                    <Field
                      label="Sensitivity"
                      value={sensitivity}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(v) => {
                        setSensitivity(v)
                        setSource('Analysis')
                      }}
                    />
                    <button
                      className="text-button"
                      onClick={() => {
                        setSensitivity(50)
                        setScale('Medium')
                        setView('Sheet')
                        setLayer('Edges')
                        setSource('Analysis')
                      }}
                    >
                      Reset
                    </button>
                  </Section>
                </>
              )}
            </>
          )}
        </div>
        {drawing && maps && (
          <div className="dock">
            <p role="status">
              {(needsColour && lab.error ? lab.error : ready?.error) ??
                (!ready
                  ? 'Drawing…'
                  : paths?.length
                    ? paths.length + ' strokes · ' + Math.round(drawingLength(paths)) + ' mm'
                    : 'No strokes · Check the mask and spacing')}
            </p>
            {area === 'Sheet' ? (
              <button className="primary" onClick={() => setArea('Mask')}>
                View mask
              </button>
            ) : (
              <button className="primary" disabled={!job} onClick={() => setStep('Plot')}>
                {whole ? 'Plot sheet' : areas.length === 2 ? 'Plot both masks' : 'Plot mask'}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  )
}
