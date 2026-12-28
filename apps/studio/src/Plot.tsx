import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { registry, type Composition } from '@pentimento/composition'
import { drawingLength, type Path } from '@pentimento/engine'
import { refineUrl } from './navigation'
import { useGallery, useUndoKeys } from './useGallery'
import { Choice, Field, Section, millimetres } from './controls'
import { Sheet } from './Sheet'
import type { Artwork } from './useProposals'

function travel(paths: Path[]) {
  let total = 0
  for (let i = 1; i < paths.length; i++) {
    const a = paths[i - 1].at(-1)!, b = paths[i][0]
    total += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return total
}

const budgeted = new Set(['counterweight', 'membranes', 'moire'])

interface Props {
  index: number
  scan: Artwork
  file: string
  paths?: Path[]
  status: ReactNode
  busy: boolean
  onExport(paths: Path[], config: Composition): Promise<string | undefined>
}

export function Plot({ index, scan, file, paths, status, busy, onExport }: Props) {
  const { entries, change } = useGallery()
  const { config } = entries[index]
  const spec = registry[config.generator.type]
  const [view, setView] = useState<'machine' | 'together'>('machine')
  const [progress, setProgress] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const frame = useRef(0)
  useUndoKeys(index)

  const facts = useMemo(() => paths && {
    ink: drawingLength(paths), air: travel(paths), lifts: paths.length,
    points: paths.reduce((n, p) => n + p.length, 0),
  }, [paths])

  useEffect(() => { setPlaying(false); setProgress(1) }, [paths])
  useEffect(() => {
    if (!playing) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setProgress(1); setPlaying(false); return }
    let last = performance.now()
    const tick = (now: number) => {
      const dt = now - last
      last = now
      setProgress(p => {
        const next = Math.min(1, (p >= 1 ? 0 : p) + dt / 12000)
        if (next >= 1) setPlaying(false)
        return next
      })
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [playing])

  const ready = !busy && !!paths?.length

  return <div className="plot-stage">
    <Sheet scan={scan} config={config} paths={paths} mode={view} opacity={0.55} progress={progress}>
      <div className="sheet-bar">
        <Choice label="Show" options={['machine', 'together'] as const} value={view}
          names={{ machine: 'Pen', together: 'On the scan' }} onChange={setView} />
        <span className="bar-gap" />
        <div className="simulate">
          <button className="text-button" disabled={!ready} onClick={() => setPlaying(!playing)}>
            {playing ? 'Pause' : progress < 1 ? 'Resume' : 'Simulate'}
          </button>
          <input type="range" aria-label="Drawing progress" min={0} max={1000} value={Math.round(progress * 1000)}
            disabled={!ready} onChange={e => { setPlaying(false); setProgress(+e.target.value / 1000) }} />
        </div>
      </div>
    </Sheet>

    <aside className="inspector">
      <div className="inspector-body">
        <header className="inspector-head"><h1>{spec.name}</h1></header>
        <dl className="credits">
          <dt><span className="hand-dot" />Hand</dt><dd>{file}</dd>
          <dt><span className="machine-mark" />Machine</dt><dd>{spec.name} <span className="mono">{config.take}</span></dd>
        </dl>

        <Section title="Pen">
          <Field label="Pen width (mm)" min={0.01} max={1} step={0.01} value={config.pen.width}
            format={v => v.toFixed(2)}
            onChange={value => change(index, { ...config, pen: { ...config.pen, width: value } }, 'pen')} />
          <Field label="Margin (mm)" min={1} max={50} step={0.5} value={config.paper.margin}
            onChange={value => change(index, { ...config, paper: { ...config.paper, margin: value } }, 'margin')} />
          {budgeted.has(config.generator.type) && <>
            <Field label="Drawing budget (mm)" min={200} max={25000} step={50} value={config.maxDrawingLength}
              onChange={value => change(index, { ...config, maxDrawingLength: value }, 'budget')} />
          </>}
        </Section>

        <Section title="Plot">
          {facts && <dl className="facts">
            <dt>Ink</dt><dd aria-label="Drawing length">{facts.ink.toFixed(1)} mm</dd>
            <dt>Travel, unoptimised</dt><dd>{millimetres(facts.air)}</dd>
            <dt>Lifts</dt><dd>{facts.lifts}</dd>
            <dt>Points</dt><dd>{facts.points.toLocaleString('en')}</dd>
          </dl>}
        </Section>
      </div>
      <footer className="dock">
        <div className="dock-facts">{message ? <p className="status" data-error>{message}</p> : status}</div>
        <button className="primary block" disabled={!ready}
          onClick={async () => { if (paths) setMessage(await onExport(paths, config) ?? '') }}>Export SVG</button>
        <Link className="back" to={refineUrl(config.generator.type)}>Back</Link>
      </footer>
    </aside>
  </div>
}
