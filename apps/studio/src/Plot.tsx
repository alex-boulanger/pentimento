import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { registry, type PlotSettings } from '@pentimento/composition'
import { drawbot, planPlot, playback, type Path, type PlotJob } from '@pentimento/engine'
import type { savePlot } from './desktop'
import { refineUrl } from './navigation'
import { useGallery, useUndoKeys } from './useGallery'
import { Choice, Section, millimetres } from './controls'
import { Sheet } from './Sheet'
import type { Artwork } from './useProposals'

interface Props {
  index: number
  scan: Artwork
  file: string
  paths?: Path[]
  status: ReactNode
  busy: boolean
  onExport: typeof savePlot
}

function duration(seconds: number) {
  const total = Math.ceil(seconds)
  return Math.floor(total / 60) + ' min ' + total % 60 + ' s'
}

function Facts({ job }: { job: PlotJob }) {
  const saved = 100 * (job.before - job.travel) / job.before
  return <dl className="facts">
    <dt>Ink</dt><dd aria-label="Drawing length">{job.ink.toFixed(1)} mm</dd>
    <dt>Travel before</dt><dd>{millimetres(job.before)}</dd>
    <dt>Travel now</dt><dd>{millimetres(job.travel)}</dd>
    <dt>Travel saved</dt><dd>{saved.toFixed(1)}%</dd>
    <dt>Lifts</dt><dd>{job.paths.length}</dd>
    <dt>Points</dt><dd>{job.paths.reduce((n, p) => n + p.length, 0).toLocaleString('en')}</dd>
    <dt>Estimated time</dt><dd>{duration(job.seconds)}</dd>
  </dl>
}

export function Plot({ index, scan, file, paths, status, busy, onExport }: Props) {
  const { entries } = useGallery()
  const { config } = entries[index]
  const spec = registry[config.generator.type]
  const [optimize, setOptimize] = useState(true)
  useUndoKeys(index)
  const { job, error } = useMemo(() => {
    if (!paths?.length || busy) return {}
    try { return { job: planPlot(paths, config, optimize) } }
    catch (e) { return { error: e instanceof Error ? e.message : String(e) } }
  }, [paths, config, optimize, busy])
  return <PlotPreview scan={scan} file={file} title={spec.name} detail={String(config.take)}
    config={config} job={job} error={error} status={status}
    optimization={<label className="check"><input type="checkbox" checked={optimize}
      onChange={e => setOptimize(e.target.checked)} />Optimize paths</label>}
    back={<Link className="back" to={refineUrl(config.generator.type)}>Back</Link>}
    onSave={(job,format) => onExport(job,config,format)} />
}

interface PreviewProps {
  scan: Artwork
  file: string
  title: string
  detail: string
  config: PlotSettings
  job?: PlotJob
  error?: string
  status?: ReactNode
  optimization?: ReactNode
  back: ReactNode
  onSave(job: PlotJob, format: 'svg' | 'gcode'): Promise<string | undefined>
}

export function PlotPreview({ scan, file, title, detail, config, job, error, status, optimization, back, onSave }: PreviewProps) {
  const [view, setView] = useState<'machine' | 'together' | 'landscape'>('machine')
  const [travel, setTravel] = useState(false)
  const [progress, setProgress] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const frame = useRef(0)

  const cursor = job && playback(job, progress)
  const landscape = view === 'landscape'

  useEffect(() => { setPlaying(false); setProgress(1); setMessage('') }, [job])
  useEffect(() => {
    if (!playing || !job) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setPlaying(false); setProgress(1); return }
    let last = performance.now()
    const tick = (now: number) => {
      const dt = now - last
      last = now
      setProgress(p => Math.min(1, p + dt * 20 / (1000 * job.seconds)))
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [playing, job])
  useEffect(() => { if (progress === 1) setPlaying(false) }, [progress])

  async function save(format: 'svg' | 'gcode') {
    if (!job || saving) return
    setSaving(true)
    try { setMessage(await onSave(job, format) ?? '') }
    finally { setSaving(false) }
  }

  return <div className="plot-stage">
    <Sheet scan={scan} config={config} paths={job?.paths} mode={landscape ? 'machine' : view}
      opacity={0.55} landscape={landscape} progress={cursor?.fraction}
      tools={<span className="hint">{landscape ? '297 × 210 mm · Bottom-left origin' : '210 × 297 mm · Portrait'}</span>}
      overlay={job && <svg className="plot-overlay" viewBox="0 0 210 297" aria-label="Plotter position">
        {travel && <g stroke="#c34b25" strokeWidth="0.35" strokeDasharray="1.6 1.2">
          {job.air.map(([a,b], i) => <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />)}
        </g>}
        {landscape && <g transform="rotate(90)" fill="#b63f1b">
          <circle r="1.5" /><text x="2" y="-2" fontSize="4">0,0</text>
        </g>}
        {cursor && progress < 1 && <circle cx={cursor.x} cy={cursor.y} r="1.7" stroke="#ae3716"
          strokeWidth="0.5" fill={cursor.down ? '#ae3716' : 'white'} />}
      </svg>}>
      <div className="sheet-bar">
        <Choice label="Show" options={['machine', 'together', 'landscape'] as const} value={view}
          names={{ machine: 'Pen', together: 'On the scan', landscape: 'Machine' }} onChange={setView} />
        <span className="bar-gap" />
        <div className="simulate">
          <button className="text-button" disabled={!job} onClick={() => {
            if (progress >= 1) setProgress(0)
            setPlaying(!playing)
          }}>{playing ? 'Pause' : progress < 1 ? 'Resume' : 'Simulate'}</button>
          <input type="range" aria-label="Drawing progress" min={0} max={1000} value={Math.round(progress * 1000)}
            disabled={!job} onChange={e => { setPlaying(false); setProgress(+e.target.value / 1000) }} />
          <span className="hint">20×</span>
        </div>
      </div>
    </Sheet>

    <aside className="inspector">
      <div className="inspector-body">
        <header className="inspector-head"><h1>{title}</h1></header>
        <dl className="credits">
          <dt><span className="hand-dot" />Hand</dt><dd>{file}</dd>
          <dt><span className="machine-mark" />Machine</dt><dd>{title} <span className="mono">{detail}</span></dd>
        </dl>
        <Section title="Plot">
          {optimization}
          <label className="check"><input type="checkbox" checked={travel}
            onChange={e => setTravel(e.target.checked)} />Show pen-up travel</label>
          {job && <Facts job={job} />}
        </Section>
        <Section title="LY DrawBot · A4 landscape">
          <dl className="facts">
            <dt>Drawing</dt><dd>{drawbot.draw} mm/min</dd>
            <dt>Travel</dt><dd>{drawbot.travel} mm/min</dd>
            <dt>Work origin</dt><dd>Bottom left</dd>
          </dl>
        </Section>
      </div>
      <footer className="dock">
        <div className="dock-facts">{error || message ? <p role="alert" className="status" data-error>{error || message}</p>
          : job ? <p role="status" className="status">{job.paths.length} paths</p> : status}</div>
        <button className="primary block" disabled={!job || saving} onClick={() => save('gcode')}>Export G-code</button>
        <button className="text-button" disabled={!job || saving} onClick={() => save('svg')}>Export SVG</button>
        {back}
      </footer>
    </aside>
  </div>
}
