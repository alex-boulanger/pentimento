import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { common, composition, registry, spatial } from '@pentimento/composition'
import { drawingLength, type Path } from '@pentimento/engine'
import { plotUrl, refineUrl } from './navigation'
import { useGallery, useUndoKeys } from './useGallery'
import { Choice, Field, Section, millimetres } from './controls'
import { Sheet, type Mode, type Reading } from './Sheet'
import { Thumbnail } from './Proposals'
import type { Artwork } from './useProposals'

const modes = ['hand', 'compare', 'together', 'machine'] as const
const modeNames = { hand: 'Hand', compare: 'Compare', together: 'Both', machine: 'Machine' }

interface Props {
  index: number
  scan: Artwork
  draft?: Artwork
  drafts: Map<string, Path[]>
  paths?: Path[]
  status: ReactNode
  busy: boolean
  resolution: number
  setResolution(value: number): void
}

export function Refine({ index, scan, draft, drafts, paths, status, busy, resolution, setResolution }: Props) {
  const { entries, history, toggle, change, shuffle, restore, undo, redo } = useGallery()
  const { config, kept } = entries[index]
  const { generator } = config
  const spec = registry[generator.type]
  const [mode, setMode] = useState<Mode>('together')
  const [reading, setReading] = useState<Reading | null>(null)
  const [opacity, setOpacity] = useState(70)
  const field = spec.supportsSpatial && config.spatialEnabled
  const readings: (Reading | 'Off')[] = field ? ['Off', 'Light', 'Edges', 'Direction', 'Field'] : ['Off', 'Light', 'Edges', 'Direction']
  useUndoKeys(index)
  useEffect(() => { if (reading === 'Field' && !field) setReading(null) }, [reading, field])

  function sliders(controls: typeof spec.controls | typeof common | typeof spatial, shared: boolean) {
    const values: Record<string, unknown> = shared ? config : generator.params
    const limited = generator.type === 'counterweight' || generator.type === 'membranes'
    return Object.entries(controls).filter(([key]) => key !== 'shape' && !(limited && key === 'density'))
      .map(([key, { label, min, max, step }]) =>
        <Field key={key} label={label} min={min} max={max} step={step} value={Number(values[key])}
          onChange={value => change(index, composition.parse(shared ? { ...config, [key]: value } :
            { ...config, generator: { ...generator, params: { ...generator.params, [key]: value } } }), key)} />)
  }

  return <div className="refine-stage">
    <nav className="strip" aria-label="Proposals">
      {entries.map((entry, i) => {
        const kind = entry.config.generator.type
        return <Link key={kind} to={refineUrl(kind)} aria-current={i === index ? 'page' : undefined}
          className="strip-item" title={registry[kind].description}>
          {draft && <Thumbnail scan={draft} config={entry.config} paths={drafts.get(kind)} />}
          <span>{registry[kind].name}{entry.kept && <i className="kept-mark" aria-label="kept">K</i>}</span>
        </Link>
      })}
    </nav>

    <Sheet scan={scan} config={config} paths={paths} mode={mode} reading={reading} opacity={opacity / 100}
      tools={mode === 'together' && !reading && <label className="inline-range">Hand
        <input type="range" aria-label="Painting opacity" value={opacity} onChange={e => setOpacity(+e.target.value)} />
        <output className="mono">{opacity}%</output>
      </label>}>
      <div className="sheet-bar">
        <Choice label="View" options={modes} names={modeNames} value={mode} onChange={setMode} />
        <span className="bar-gap" />
        <Choice label="Machine's reading" options={readings} value={reading ?? 'Off'}
          names={{ Off: 'No map' }}
          onChange={value => setReading(value === 'Off' ? null : value)} />
      </div>
    </Sheet>

    <aside className="inspector refine" data-generator={generator.type}>
      <div className="inspector-body">
        <header className="inspector-head">
          <h1>{spec.name}</h1>
          <button className="text-button" aria-pressed={kept} onClick={() => toggle(index)}>Keep</button>
        </header>
        <p className="lede">{spec.description}</p>

        <div className="take">
          <label htmlFor="take">Take</label>
          <input id="take" type="number" min={1} max={4294967295} value={config.take} onChange={event => {
            const take = event.target.valueAsNumber
            if (event.target.validity.valid && Number.isInteger(take)) change(index, { ...config, take }, 'take')
          }} />
          <button className="text-button" disabled={kept} onClick={() => shuffle(index)}>Randomize</button>
        </div>

        <Section title="Gesture">
          {generator.type === 'counterweight' && <label className="field">
            <span>Shape</span>
            <select aria-label="Shape" value={generator.params.shape}
              onChange={event => change(index, { ...config, generator: {
                ...generator, params: { ...generator.params, shape: Number(event.target.value) },
              } }, 'shape')}>
              {['Circles', 'Arcs', 'Triangles', 'Segments'].map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
          </label>}
          {sliders(spec.controls, false)}
        </Section>

        <Section title="Response">{sliders(common, true)}</Section>

        {spec.supportsSpatial && <Section title="Field" aside={field &&
          <button className="text-button" aria-pressed={reading === 'Field'}
            onClick={() => setReading(reading === 'Field' ? null : 'Field')}>Map</button>}>
          <label className="check">
            <input type="checkbox" checked={config.spatialEnabled}
              onChange={event => change(index, { ...config, spatialEnabled: event.target.checked })} />
            On
          </label>
          {config.spatialEnabled ? <>
            {sliders(spatial, true)}
          </> : null}
        </Section>}

        <Section title="Pen">
          <Field label="Pen width (mm)" min={0.01} max={1} step={0.01} value={config.pen.width}
            format={v => v.toFixed(2)}
            onChange={value => change(index, { ...config, pen: { ...config.pen, width: value } }, 'pen')} />
          <Field label="Margin (mm)" min={1} max={50} step={0.5} value={config.paper.margin}
            onChange={value => change(index, { ...config, paper: { ...config.paper, margin: value } }, 'margin')} />
          <Field label="Drawing budget (mm)" min={200} max={25000} step={50} value={config.maxDrawingLength}
            onChange={value => change(index, { ...config, maxDrawingLength: value }, 'budget')} />
          <Field label="Maximum strokes" min={10} max={500} step={1} value={config.maxStrokes}
            onChange={value => change(index, { ...config, maxStrokes: value }, 'strokes')} />
        </Section>

        <Section title="Resolution">
          <select aria-label="Analysis resolution" value={resolution} onChange={e => setResolution(+e.target.value)}>
            <option value="768">768 px</option>
            <option value="1536">1536 px</option>
            <option value="3072">3072 px</option>
          </select>
        </Section>
        <div className="history">
          <button className="text-button" disabled={!history[index].past.length} onClick={() => undo(index)} title="⌘Z">Undo</button>
          <button className="text-button" disabled={!history[index].future.length} onClick={() => redo(index)} title="⇧⌘Z">Redo</button>
          <button className="text-button" onClick={() => restore(index)}>Defaults</button>
        </div>
      </div>
      <footer className="dock">
        <div className="dock-facts">{status}{paths && <span className="mono">{millimetres(drawingLength(paths))}</span>}</div>
        <Link className={'primary block' + (busy || !paths?.length ? ' is-disabled' : '')}
          aria-disabled={busy || !paths?.length} to={plotUrl(generator.type)}
          onClick={e => { if (busy || !paths?.length) e.preventDefault() }}>Plot</Link>
      </footer>
    </aside>
  </div>
}

