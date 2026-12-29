import { useMemo, useRef, useState, type PointerEvent } from 'react'
import {
  analyzeExtension,
  brushDefaults,
  brushStudy,
  overlapJob,
  varyDrawing,
  defaultSuture,
  defaultTranscription,
  inferWash,
  transcribe,
  detectReserve,
  reserveAxes,
  reserveStrip,
  suture,
  sutureSettings,
  sutureGestures,
  type Reserve,
  type Point,
  type SutureMethod,
} from '@pentimento/engine'
import { Choice, Field, Section, millimetres } from './controls'
import { saveDrawing } from './desktop'
import { PlotPreview } from './Plot'
import { Sheet } from './Sheet'
import type { Artwork } from './useProposals'

import { ExtensionLayer, layerHints, sourceLayers, type Layer } from './ExtensionLayers'
import { ExtensionGallery, newTakes, treatments, type Treatment, type Take } from './ExtensionGallery'

export type ExtensionStage = 'Mask' | 'Proposals' | 'Refine' | 'Plot'
const labels: Record<string, string> = {
  presence: 'Presence',
  fragmentation: 'Fragmentation',
  texture: 'Texture',
  density: 'Density',
  contrast: 'Contrast',
  influence: 'Direction influence',
  flow: 'Flow',
  curvature: 'Curvature',
  persistence: 'Persistence',
}

const initial: Reserve = {
  x: 105,
  y: 148.5,
  width: 80,
  length: 140,
  angle: -90,
}
const methods = {
  gestures: 'All edges',
  local: 'Local tangents',
  global: 'Whole sheet',
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
]

function fits(m: Reserve) {
  const { rotate } = reserveAxes(m.angle)
  return corners.every(([i, j]) => {
    const p = rotate((i * m.length) / 2, (j * m.width) / 2)
    return Math.abs(m.x + p.x - 105) <= 105 && Math.abs(m.y + p.y - 148.5) <= 148.5
  })
}

type Drag = { start: Point; mask: Reserve; action: string }
function MaskEditor({
  scan,
  mask,
  change,
  detect,
  finish,
  inset,
}: {
  scan: Artwork
  mask: Reserve
  change(m: Reserve): void
  detect: boolean
  finish(message: string): void
  inset: number
}) {
  const drag = useRef<Drag | undefined>(undefined)
  const local = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) * 210) / r.width,
      y: ((e.clientY - r.top) * 297) / r.height,
    }
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    const start = local(e)
    if (detect) {
      e.stopPropagation()
      const m = detectReserve(scan.image, start)
      if (m) change(m)
      finish(m ? '' : 'No enclosed white rectangle found. Adjust the mask manually.')
      return
    }
    const action = (e.target as SVGElement).dataset.action
    if (!action) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { start, mask, action }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    e.stopPropagation()
    const { start, mask: m, action } = drag.current
    const p = local(e)
    const dx = p.x - start.x,
      dy = p.y - start.y
    if (action === 'move') {
      change({ ...m, x: clamp(m.x + dx, 0, 210), y: clamp(m.y + dy, 0, 297) })
    } else if (action === 'rotate') {
      const turn = Math.atan2(p.y - m.y, p.x - m.x) - Math.atan2(start.y - m.y, start.x - m.x)
      const angle = m.angle + (turn * 180) / Math.PI
      change({ ...m, angle: ((angle + 540) % 360) - 180 })
    } else {
      const [i, j] = corners[Number(action)]
      const { project, rotate } = reserveAxes(m.angle)
      const { u, v } = project(dx, dy)
      const length = clamp(m.length + i * u, 6, 297),
        width = clamp(m.width + j * v, 6, 210)
      const shift = rotate((i * (length - m.length)) / 2, (j * (width - m.width)) / 2)
      change({ ...m, length, width, x: m.x + shift.x, y: m.y + shift.y })
    }
  }
  const a = mask.length / 2,
    b = mask.width / 2
  return (
    <svg
      className="mask-editor"
      viewBox="0 0 210 297"
      aria-label="Mask selection"
      data-detect={detect}
      onPointerDown={down}
      onPointerMove={move}
      onLostPointerCapture={() => {
        drag.current = undefined
      }}
    >
      <g transform={`translate(${mask.x} ${mask.y}) rotate(${mask.angle})`}>
        <rect
          data-action="move"
          x={-a}
          y={-b}
          width={2 * a}
          height={2 * b}
          fill="#155f6810"
          stroke="#115562"
          strokeWidth=".55"
          style={{ cursor: 'move' }}
        />
        {a > inset && b > inset && (
          <rect
            pointerEvents="none"
            x={-a + inset}
            y={-b + inset}
            width={2 * (a - inset)}
            height={2 * (b - inset)}
            fill="none"
            stroke="#115562"
            strokeDasharray="1.5 1"
            strokeWidth=".25"
          />
        )}
        <path d={`M${a} 0h9`} stroke="#115562" strokeWidth=".45" />
        <circle data-action="rotate" className="rotate" cx={a + 9} r="2.7" />
        {corners.map(([i, j], k) => (
          <circle key={k} data-action={k} cx={a * i} cy={b * j} r="2.3" />
        ))}
      </g>
    </svg>
  )
}

interface Props {
  scan: Artwork
  file: string
  step: ExtensionStage
  setStep(step: ExtensionStage): void
  open(): void
}

export function Extension({ scan, file, step, setStep, open }: Props) {
  const [mask, setMask] = useState(initial)
  const [detect, setDetect] = useState(false)
  const [message, setMessage] = useState('')
  const [method, setMethod] = useState<SutureMethod | 'gestures'>('gestures')
  const [controls, setControls] = useState(defaultTranscription)
  const [brushes, setBrushes] = useState(brushDefaults)
  const [selected, setSelected] = useState<Treatment>('Imprint')
  const [takes, setTakes] = useState(newTakes)
  const current = takes[treatments.indexOf(selected)]
  const [options, setOptions] = useState({ ...defaultSuture, threshold: 40 })
  const [layer, setLayer] = useState<Layer>('Artwork')
  const [showInk, setShowInk] = useState(true)
  const [guides, setGuides] = useState(false)
  const [manual, setManual] = useState<{ direction: 'width' | 'length'; threshold: number }>()
  const editing = step === 'Mask'
  const { allowance } = options
  const analysis = useMemo(
    () => (editing ? undefined : analyzeExtension(scan.image, mask)),
    [scan, mask, editing],
  )
  const automatic = method === 'gestures'
  const [cutoff, setCutoff] = useState(20)
  const stitches = useMemo(
    () => (analysis && automatic ? sutureGestures(analysis, { ...options, threshold: cutoff }) : undefined),
    [analysis, automatic, options, cutoff],
  )
  const suggestion = useMemo(() => {
    if (!analysis || automatic) return
    const values = analysis.arrivals.map((p) => 100 * p.tone).sort((a, b) => a - b)
    const thresholds = [
      40,
      ...[0.65, 0.4, 0.82].map((f) =>
        Math.min(120, Math.max(4, Math.round(values[Math.floor(f * values.length)]))),
      ),
    ]
    for (const threshold of new Set(thresholds))
      for (const direction of ['width', 'length'] as const) {
        const oriented =
          direction === 'width'
            ? mask
            : { ...mask, angle: mask.angle + 90, width: mask.length, length: mask.width }
        const candidate = suture(
          scan.image,
          {
            ...defaultSuture,
            ...reserveStrip(oriented),
            threshold,
            allowance,
          },
          sutureSettings,
          analysis.normalize,
        )
        if (candidate.global.job) return { direction, threshold }
      }
  }, [analysis, scan, mask, allowance, automatic])
  const { direction, threshold } = manual ?? suggestion ?? { direction: 'width', threshold: 40 }
  const result = useMemo(() => {
    if (editing || automatic) return
    const oriented =
      direction === 'width'
        ? mask
        : { ...mask, angle: mask.angle + 90, width: mask.length, length: mask.width }
    return suture(
      scan.image,
      { ...options, ...reserveStrip(oriented), threshold },
      sutureSettings,
      analysis?.normalize,
    )
  }, [scan, mask, options, editing, direction, threshold, analysis, automatic])
  const study = automatic ? stitches : result?.[method]
  const wash = useMemo(
    () =>
      analysis && inferWash(scan.image, mask, allowance, controls.reach, sutureSettings, analysis.pigment),
    [scan, mask, allowance, analysis, controls.reach],
  )
  const inferred = useMemo(() => transcribe(wash, controls), [wash, controls])
  const imprint = useMemo(
    () => analysis && brushStudy(analysis, 'Imprint', allowance, 1, brushes, 0),
    [analysis, allowance, brushes.Imprint],
  )
  const hatch = useMemo(
    () => analysis && brushStudy(analysis, 'Hatching', allowance, 1, brushes, 0),
    [analysis, allowance, brushes.Hatching],
  )
  const flow = useMemo(
    () => analysis && brushStudy(analysis, 'Undercurrent', allowance, 1, brushes, 0),
    [analysis, allowance, brushes.Undercurrent],
  )
  const activeBrush = [imprint, hatch, flow][treatments.indexOf(selected)]
  const jobs = useMemo(
    () =>
      [imprint?.job, hatch?.job, flow?.job, inferred, study?.job].map(
        (base, i) =>
          analysis &&
          overlapJob(
            analysis,
            varyDrawing(analysis, base, allowance, takes[i].take, takes[i].variation),
            allowance,
            takes[i].overlap,
            takes[i].take,
          ),
      ),
    [analysis, imprint, hatch, flow, inferred, study, allowance, takes],
  )
  const job = jobs[treatments.indexOf(selected)]
  const raw = sourceLayers.find((l) => l === layer)
  const tails = useMemo(
    () =>
      analysis && job
        ? job.paths.flatMap((path) => {
            const a = path[0],
              b = path.at(-1)!
            if (!analysis.frame.contains(a.x, a.y)) return [[a, path[1]]]
            if (!analysis.frame.contains(b.x, b.y)) return [[b, path.at(-2)!]]
            return []
          })
        : [],
    [job, analysis],
  )
  function update(name: Treatment, patch: Partial<Take>) {
    setTakes((old) => old.map((t) => (t.name === name ? { ...t, ...patch } : t)))
  }
  function redraw(name?: Treatment) {
    setTakes((old) =>
      old.map((t) => (t.kept || (name && t.name !== name) ? t : { ...t, take: (t.take % 999) + 1 })),
    )
  }
  function changeMask(next: Reserve) {
    setManual(undefined)
    setMask(next)
    setTakes(newTakes())
  }
  const inset = options.allowance + sutureSettings.pen.width / 2
  const valid = fits(mask) && Math.min(mask.width, mask.length) > 2 * inset
  function finish(text: string) {
    setDetect(false)
    setMessage(text)
  }
  function adjust(key: keyof Reserve, min: number, max: number, label: string) {
    return (
      <Field
        label={label}
        value={mask[key]}
        min={min}
        max={max}
        step={0.1}
        format={(v) => v.toFixed(1) + (key === 'angle' ? '°' : ' mm')}
        onChange={(v) => changeMask({ ...mask, [key]: v })}
      />
    )
  }
  function tune(
    key: 'threshold' | 'tension' | 'continuity' | 'bundle' | 'density' | 'allowance',
    label: string,
    min: number,
    max: number,
    step: number,
  ) {
    return (
      <Field
        label={label}
        min={min}
        max={max}
        step={step}
        value={key === 'threshold' ? (automatic ? cutoff : threshold) : options[key]}
        onChange={(v) =>
          key === 'threshold'
            ? automatic
              ? setCutoff(v)
              : setManual({ threshold: v, direction })
            : setOptions({ ...options, [key]: v })
        }
      />
    )
  }
  if (step === 'Proposals')
    return (
      <ExtensionGallery
        scan={scan}
        mask={mask}
        jobs={jobs}
        takes={takes}
        select={(name) => {
          setSelected(name)
          setLayer('Artwork')
          setShowInk(true)
          setStep('Refine')
        }}
        redraw={redraw}
        toggle={(name) => update(name, { kept: !takes[treatments.indexOf(name)].kept })}
        edit={() => setStep('Mask')}
      />
    )
  if (step === 'Plot')
    return (
      <PlotPreview
        scan={scan}
        file={file}
        title={selected}
        detail={`Take ${current.take} · ${tails.length} ends on paint`}
        job={job}
        config={sutureSettings}
        back={
          <button className="back" onClick={() => setStep('Refine')}>
            Back
          </button>
        }
        onSave={(job, format) =>
          saveDrawing(
            job,
            sutureSettings,
            format,
            selected === 'Suture' ? 'pentimento-suture-' + method : 'pentimento-' + selected.toLowerCase(),
          )
        }
      />
    )

  return (
    <div className="scan-stage">
      <Sheet
        key={step}
        scan={scan}
        config={sutureSettings}
        mode="together"
        opacity={1}
        paths={showInk ? job?.paths : undefined}
        reading={editing ? null : raw}
        layerHint={editing ? undefined : layerHints[layer]}
        underlay={
          analysis &&
          !raw &&
          layer !== 'Artwork' && (
            <ExtensionLayer layer={layer} analysis={analysis} wash={wash} study={activeBrush} tails={tails} />
          )
        }
        measured={editing}
        overlay={
          editing ? (
            <MaskEditor
              scan={scan}
              mask={mask}
              detect={detect}
              finish={finish}
              change={(m) => {
                setMessage('')
                changeMask(m)
              }}
              inset={inset}
            />
          ) : (
            selected === 'Suture' &&
            guides && (
              <svg className="plot-overlay" viewBox="0 0 210 297" aria-label="Suture guides">
                <rect
                  transform={`translate(${mask.x} ${mask.y}) rotate(${mask.angle})`}
                  x={-mask.length / 2}
                  y={-mask.width / 2}
                  width={mask.length}
                  height={mask.width}
                  fill="none"
                  stroke="#115562"
                  strokeDasharray="2 1"
                  strokeWidth=".35"
                />
                {(stitches?.marks ?? result?.marks)?.map(({ x, y }, i) => (
                  <circle key={i} cx={x} cy={y} r="1.1" fill="#115562" />
                ))}
              </svg>
            )
          )
        }
      >
        <div className="sheet-bar">
          {editing ? (
            <span>
              {detect
                ? 'Click inside the white rectangle.'
                : 'Drag to move · Corners resize · Round handle rotates'}
            </span>
          ) : (
            <>
              <button className="text-button" onClick={() => setStep('Proposals')}>
                ← All proposals
              </button>
              <label className="extension-reading">
                Reading
                <select
                  aria-label="Reading"
                  value={layer}
                  onChange={(e) => setLayer(e.target.value as Layer)}
                >
                  <option>Artwork</option>
                  <optgroup label="Scan">
                    {sourceLayers.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Mask analysis">
                    <option>Boundary</option>
                    {activeBrush && <option>Placement</option>}
                    {selected === 'Transcription' && wash && <option>Wash</option>}
                    <option>Pigment</option>
                    <option>Texture</option>
                    <option>Flow</option>
                    <option>Confidence</option>
                    {activeBrush && <option>Gestures</option>}
                  </optgroup>
                  <option>Overlap</option>
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={showInk} onChange={(e) => setShowInk(e.target.checked)} />
                Show ink
              </label>
            </>
          )}
        </div>
      </Sheet>
      <aside className="inspector">
        <div className="inspector-body">
          <header className="inspector-head">
            <h1>{editing ? 'Mask' : selected}</h1>
            <button className="text-button" onClick={open}>
              Replace scan
            </button>
          </header>
          {editing ? (
            <>
              <Section
                title="Rectangle"
                aside={
                  <button
                    className="text-button"
                    onClick={() => {
                      changeMask(initial)
                      finish('')
                    }}
                  >
                    Reset
                  </button>
                }
              >
                <button
                  className="text-button"
                  aria-pressed={detect}
                  onClick={() => {
                    setMessage('')
                    setDetect(!detect)
                  }}
                >
                  {detect ? 'Cancel detection' : 'Detect white area'}
                </button>
                {message && <p role="status">{message}</p>}
                {adjust('length', 6, 297, 'Length')}
                {adjust('width', 6, 210, 'Width')}
                {adjust('angle', -180, 180, 'Angle')}
              </Section>
              <Section title="Centre">
                {adjust('x', 0, 210, 'X')}
                {adjust('y', 0, 297, 'Y')}
              </Section>
              <Section title="Pen clearance">
                {tune('allowance', 'Registration allowance (mm)', 0, 3, 0.1)}
                <p className="mask-note">
                  The dashed inset includes the pen’s 0.1 mm radius. Check the centred A4 crop before
                  continuing.
                </p>
              </Section>
            </>
          ) : selected !== 'Suture' && selected !== 'Transcription' ? (
            <Section title="Drawing">
              {Object.entries(brushes[selected]).map(([key, value]) => (
                <Field
                  key={key}
                  label={labels[key]}
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={value}
                  onChange={(v) => setBrushes({ ...brushes, [selected]: { ...brushes[selected], [key]: v } })}
                />
              ))}
              {!job && <p role="status">No supported strokes. Check the mask or try another proposal.</p>}
            </Section>
          ) : selected === 'Transcription' ? (
            <Section title="Wash contours">
              <p className="mask-note">
                Curves follow changes in pigment inferred from all four sides of the mask.
              </p>
              <Field
                label="Tonal bands"
                value={controls.bands}
                min={2}
                max={20}
                step={1}
                onChange={(bands) => setControls({ ...controls, bands })}
              />
              <Field
                label="Reach"
                value={controls.reach}
                min={0.3}
                max={2}
                step={0.1}
                onChange={(reach) => setControls({ ...controls, reach })}
              />
              <Field
                label="Spacing (mm)"
                value={controls.spacing}
                min={0.4}
                max={3}
                step={0.1}
                onChange={(spacing) => setControls({ ...controls, spacing })}
              />
              {!job && <p role="status">No distinct contours fit. Check the mask or try another method.</p>}
            </Section>
          ) : (
            <>
              <Section title="Matching">
                <Choice
                  label="Matching method"
                  options={['gestures', 'local', 'global'] as const}
                  names={methods}
                  value={method}
                  onChange={setMethod}
                />
              </Section>
              {!automatic && (
                <Section title="Bridge direction">
                  <Choice
                    label="Bridge direction"
                    options={['width', 'length'] as const}
                    names={{ width: 'Across width', length: 'Along length' }}
                    value={direction}
                    onChange={(direction) => setManual({ direction, threshold })}
                  />
                </Section>
              )}
              <Section title="Match">
                {tune('threshold', 'Pigment threshold', 4, 100, 1)}
                {tune('continuity', 'Continuity', 0, 1, 0.05)}
                {tune('tension', 'Tension', 0, 2, 0.05)}
                <label className="check">
                  <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} />
                  Show anchors
                </label>
              </Section>
              <Section title="Strokes">
                {tune('density', automatic ? 'Lines per gesture' : 'Lines per flank', 1, 6, 1)}
                {tune('bundle', 'Bundle width (mm)', 0, 8, 0.25)}
                <p className="mask-note">
                  {automatic ? 'All four edges' : result?.counts.join(' / ') + ' arrivals'} · {study?.matched}{' '}
                  matched
                </p>
                {!job && (
                  <p role="status">No bridge fits. Adjust the pigment threshold or check both mask edges.</p>
                )}
              </Section>
            </>
          )}
          {!editing && (
            <Section title="Integration">
              <Field
                label="Overlap (mm)"
                min={0}
                max={8}
                step={0.1}
                value={current.overlap}
                onChange={(overlap) => update(selected, { overlap })}
              />
              <p className="mask-note">
                {current.overlap
                  ? tails.length +
                    (tails.length === 1 ? ' stroke end' : ' stroke ends') +
                    ' on paint. Set to zero to stay inside the mask.'
                  : 'All strokes stay inside the dashed inset.'}
              </p>
              <Field
                label="Variation"
                min={0}
                max={1}
                step={0.01}
                value={current.variation}
                format={(v) => Math.round(v * 100) + '%'}
                onChange={(variation) => update(selected, { variation })}
              />
              <Field
                label="Take"
                min={1}
                max={999}
                step={1}
                value={current.take}
                onChange={(take) => update(selected, { take })}
              />
              <button className="text-button" disabled={current.kept} onClick={() => redraw(selected)}>
                Redraw
              </button>
            </Section>
          )}
        </div>
        <footer className="dock">
          <div className="dock-facts">
            {editing
              ? valid
                ? 'A4 · 210 × 297 mm'
                : 'Keep the rectangle and clearance inside the sheet.'
              : job && `${job.paths.length} paths · ${millimetres(job.ink)}`}
          </div>
          {editing ? (
            <button
              className="primary block"
              disabled={!valid || detect}
              onClick={() => setStep('Proposals')}
            >
              Use mask
            </button>
          ) : (
            <>
              <button className="primary block" disabled={!job} onClick={() => setStep('Plot')}>
                Plot
              </button>
              <button className="back" onClick={() => setStep('Mask')}>
                Edit mask
              </button>
            </>
          )}
        </footer>
      </aside>
    </div>
  )
}
