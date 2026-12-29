import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BrowserRouter, Link, NavLink, Navigate } from 'react-router'
import { createRoot } from 'react-dom/client'
import { kinds, registry, type Kind } from '@pentimento/composition'
import type { Path } from '@pentimento/engine'
import { plotUrl, refineUrl, useStudioRoute, type Stage } from './navigation'
import { useGallery } from './useGallery'
import { useProposals, type Artwork } from './useProposals'
import { ScanStage, Welcome, analysisDefaults } from './Scan'
import { analyze, isTauri, savePlot } from './desktop'
import { pigment } from './pigment'
import { Proposals } from './Proposals'
import { Refine } from './Refine'
import { Plot } from './Plot'
import { GenerationDialog, type Generation } from './GenerationDialog'
import { Extension, type ExtensionStage } from './Extension'
import './style.css'

const stages: { id: Stage; name: string }[] = [
  { id: 'scan', name: 'Scan' }, { id: 'proposals', name: 'Proposals' },
  { id: 'refine', name: 'Refine' }, { id: 'plot', name: 'Plot' },
]

function Studio() {
  const { entries, reset } = useGallery()
  const [settings, setSettings] = useState(analysisDefaults)
  const [pending, setPending] = useState(false)
  const [file, setFile] = useState<File>()
  const [dialog,setDialog] = useState<{ dropped?: File }>()
  const open = () => setDialog({})
  const picker = useRef<HTMLInputElement>(null)
  const nextMode = useRef<Generation>('intervention')
  const [mode,setMode] = useState<Generation>('intervention')
  const [step,setStep] = useState<ExtensionStage>('Mask')
  const extension = mode === 'extension'
  const { stage, selected, redirect, resolution: studioResolution, setResolution, navigate } = useStudioRoute(!!file)
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const scans = useMemo(() => new Map<number, Artwork>(), [file, settings])
  const [scan, setScan] = useState<Artwork>()
  const [lastKind, setLastKind] = useState<Kind>()
  const resolution = extension ? 3072 : studioResolution
  const current = scans.get(resolution)
  const draft = scans.get(768)
  const results = useProposals(extension ? undefined : current, entries, selected)
  const result = selected === null ? undefined : results[selected]
  const paths = result?.paths
  const [error, setError] = useState('')
  const drafts = useMemo(() => new Map<string, Path[]>(), [draft])
  if (selected === null && current === draft) results.forEach((r, i) => {
    if (r?.paths) drafts.set(entries[i].config.generator.type, r.paths)
  })
  const source = extension ? current : draft
  const hand = useMemo(() => source && pigment(source.image), [source])

  useEffect(() => { if (selected !== null) setLastKind(kinds[selected]) }, [selected])

  function importFile(chosen: File, type: Generation) {
    setMode(type)
    setStep('Mask')
    setError('')
    reset()
    setSettings(analysisDefaults)
    setScan(undefined)
    setLastKind(undefined)
    setFile(chosen)
    navigate('/', { replace: stage === 'scan' })
  }

  useEffect(() => {
    if (!file) return
    const cached = scans.get(resolution)
    if (cached) {
      setScan(cached)
      setPending(false)
      setError('')
      return
    }
    const controller = new AbortController()
    setPending(true)
    setError('')
    const timer = setTimeout(() => {
      analyze(file, resolution, settings, controller.signal)
        .then(art => {
          if (controller.signal.aborted) return
          scans.set(resolution, art)
          setScan(art)
        })
        .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e)) })
        .finally(() => { if (!controller.signal.aborted) setPending(false) })
    }, 220)
    return () => { clearTimeout(timer); controller.abort() }
  }, [file, resolution, settings, scans])

  if (extension && stage !== 'scan') return <Navigate to="/" replace />
  if (redirect) return <Navigate to={redirect} replace />

  const failed = error || result?.error
  const message = failed || (pending ? 'Analysing' :
    selected !== null ? paths ? paths.length + ' paths' : 'Drawing' : '')
  const status = <p role="status" className="status" data-error={failed ? true : undefined}>{message}</p>
  const view = current ?? scan
  const busy = pending || !!error
  const ready = results.filter(r => r?.paths).length
  const kind = selected !== null ? kinds[selected] : lastKind
  const reachable: Record<Stage, string | null> = {
    scan: '/', proposals: file && draft ? '/proposals' : null,
    refine: file && kind ? refineUrl(kind) : null, plot: file && kind ? plotUrl(kind) : null,
  }

  return <div className="studio"
    style={{ '--hand': hand?.colour, '--hand-ink': hand?.ink } as CSSProperties}
    onDragEnter={event => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      dragDepth.current++
      setDragging(true)
    }}
    onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    }}
    onDragLeave={() => {
      if (dragDepth.current && --dragDepth.current === 0) setDragging(false)
    }}
    onDrop={event => {
      event.preventDefault()
      dragDepth.current = 0
      setDragging(false)
      const dropped = event.dataTransfer.files[0]
      if (dropped) setDialog({ dropped })
    }}>
    <header className="topbar">
      <Link to="/" className="wordmark">Pentimento</Link>
      <nav aria-label="Studio" className="stages">
        {extension ? (['Mask','Proposals','Refine','Plot'] as const).map((name,i) =>
          <button key={name} className="stage-link" aria-current={step === name ? 'page' : undefined}
            disabled={i > (step === 'Mask' ? 0 : step === 'Proposals' ? 1 : step === 'Refine' ? 2 : 3)}
            onClick={() => setStep(name)}>{name}</button>) : stages.map(s => {
          const to = reachable[s.id]
          return to ? <NavLink key={s.id} to={to} aria-current={stage === s.id ? 'page' : undefined}
            className="stage-link">{s.name}</NavLink>
            : <span key={s.id} className="stage-link" aria-disabled="true">{s.name}</span>
        })}
      </nav>
      <div className="topbar-end">
      <div className="authors" aria-label="Authors">
        {file && <><span className="hand-dot" /><span className="author-file" title={file.name}>{file.name}</span></>}
        {kind && stage !== 'scan' && stage !== 'proposals' && <><span className="plus">+</span><span className="machine-mark" />{registry[kind].name}</>}
      </div>
      </div>
    </header>

    <main className="stage" data-stage={stage}>
      {!file || !view ? (file && !error
        ? <div className="loading"><p role="status" className="mono">Analysing</p></div>
        : <Welcome error={error} open={open} />)
        : extension ? <Extension key={file.name} scan={view} file={file.name} open={open} step={step} setStep={setStep}/>
        : stage === 'scan' ? <ScanStage open={open} scan={view} config={entries[0].config} file={file.name}
          settings={settings} setSettings={setSettings} status={status} ready={ready} total={entries.length} />
        : stage === 'proposals' || selected === null ? <Proposals scan={view} results={results} />
        : stage === 'refine' ? <Refine index={selected} scan={view} draft={draft} drafts={drafts} paths={paths}
          status={status} busy={busy} resolution={resolution} setResolution={setResolution} />
        : <Plot index={selected} scan={view} file={file.name} paths={paths} status={status} busy={busy}
          onExport={savePlot} />}
    </main>

    {dialog && <GenerationDialog dropped={dialog.dropped} cancel={() => setDialog(undefined)}
      choose={type => {
        setDialog(undefined)
        if (dialog.dropped) importFile(dialog.dropped, type)
        else {
          nextMode.current = type
          picker.current!.click()
        }
      }} />}
    <input ref={picker} id="scan" className="sr-only" type="file" accept=".jpg,.jpeg,.png,.tif,.tiff"
      onChange={event => {
        const chosen = event.target.files?.[0]
        if (chosen) importFile(chosen,nextMode.current)
        event.target.value = ''
      }} />
    {dragging && <div className="drop-veil">{file ? 'Replace scan' : 'Drop scan'}</div>}
  </div>
}

createRoot(document.getElementById('root')!).render(
  isTauri() ? <BrowserRouter><Studio /></BrowserRouter> : <p>Open Pentimento in the desktop app.</p>
)
