import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { Composition } from '@pentimento/composition'
import { Field, Section } from './controls'
import { Picture, Sheet, useReading, type Reading } from './Sheet'
import type { Artwork } from './useProposals'

export const analysisDefaults = { scale: 1, x: 0.5, y: 0.5, smoothing: 1 }
export type Settings = typeof analysisDefaults

export function Welcome({ error, open }: { error: string; open(): void }) {
  return <div className="welcome">
    <button onClick={open} className="welcome-sheet">
      <strong>Drop a scan</strong>
      <span>or browse</span>
    </button>
    <p className="welcome-meta">PNG, JPEG, TIFF · A4 portrait</p>
    {error && <p className="status" data-error role="alert">{error}</p>}
  </div>
}

const readings: Reading[] = ['Light', 'Edges', 'Direction']

function ReadingButton({ scan, reading, active, onClick }: { scan: Artwork; reading: Reading; active: boolean; onClick(): void }) {
  const map = useReading(scan, reading)
  return <button className="reading" aria-pressed={active} onClick={onClick}>
    <Picture image={map} label={reading + ' map'} />
    <span>{reading}</span>
  </button>
}

interface Props {
  scan: Artwork
  config: Composition
  file: string
  settings: Settings
  setSettings(settings: Settings): void
  status: ReactNode
  ready: number
  open(): void
  total: number
}

export function ScanStage({ scan, config, file, settings, setSettings, status, ready, total, open }: Props) {
  const [reading, setReading] = useState<Reading | null>(null)
  const set = (key: keyof Settings) => (value: number) => setSettings({ ...settings, [key]: value })
  return <div className="scan-stage">
    <Sheet scan={scan} config={config} mode="hand" reading={reading} measured />
    <aside className="inspector">
      <div className="inspector-body">
        <header className="inspector-head">
          <h1 className="file-name" title={file}>{file}</h1>
          <button onClick={open} className="text-button">Replace</button>
        </header>

        <Section title="Crop" aside={<button className="text-button" onClick={() =>
          setSettings({ ...analysisDefaults, smoothing: settings.smoothing })}>Reset</button>}>
          <Field label="Scale" min={1} max={4} step={0.05} value={settings.scale} onChange={set('scale')} />
          <Field label="X" min={0} max={1} step={0.01} value={settings.x} onChange={set('x')} />
          <Field label="Y" min={0} max={1} step={0.01} value={settings.y} onChange={set('y')} />
        </Section>

        <Section title="Reading">
          <div className="readings">
            {readings.map(r => <ReadingButton key={r} scan={scan} reading={r} active={reading === r}
              onClick={() => setReading(reading === r ? null : r)} />)}
          </div>
          <Field label="Smoothing σ" min={0.25} max={5} step={0.25} value={settings.smoothing} onChange={set('smoothing')} />
        </Section>
      </div>
      <footer className="dock">
        <div className="dock-facts">{status}<span>{ready}/{total}</span></div>
        <Link className="primary block" to="/proposals">Proposals</Link>
      </footer>
    </aside>
  </div>
}
