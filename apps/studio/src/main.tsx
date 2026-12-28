import { useEffect, useMemo, useRef, useState } from 'react'
import { BrowserRouter, Link, Navigate } from 'react-router'
import { useStudioRoute } from './navigation'
import { createRoot } from 'react-dom/client'
import type { Composition } from '@pentimento/composition'
import { drawingLength, svg, type Path } from '@pentimento/engine'
import { Preview } from './Preview'
import { Gallery, Controls } from './Gallery'
import { useGallery } from './useGallery'
import { useProposals, type Artwork } from './useProposals'
import './style.css'

const defaults = { scale: 1, x: 0.5, y: 0.5, smoothing: 1 }
async function analyze(file: File, resolution: number, settings: typeof defaults, signal: AbortSignal): Promise<Artwork> {
  const query = new URLSearchParams({ resolution: String(resolution), features: 'true' })
  for (const [key, value] of Object.entries(settings)) query.set(key, String(value))
  const response = await fetch('/api/analyze?' + query, {
    method: 'POST', body: file, signal,
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(error?.detail ?? 'Check that the vision service is running.')
  }
  const width = Number(response.headers.get('X-Width'))
  const height = Number(response.headers.get('X-Height'))
  const buffer = await response.arrayBuffer()
  if (response.headers.get('X-Layout') !== 'rgba8,tangent-xy-f32le,luma8,pigment-v1-f32le' ||
      buffer.byteLength < width * height * 13 + 420 * 594 * 8) throw new Error('Invalid analysis data.')
  const offset = width * height * 4
  return {
    image: new ImageData(new Uint8ClampedArray(buffer, 0, offset), width, height),
    tangent: new Float32Array(buffer, offset, width * height * 2),
    luminance: new Uint8Array(buffer, offset * 3, width * height),
    features: new Float32Array(buffer.slice(width * height * 13)),
  }
}

function download(paths: Path[], config: Composition) {
  const content = svg(paths, config.paper, config.pen.width)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: 'image/svg+xml' }))
  link.download = 'pentimento.svg'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function Studio() {
  const { entries, reset, change } = useGallery()
  const [settings, setSettings] = useState(defaults)
  const [pending, setPending] = useState(false)
  const [file, setFile] = useState<File>()
  const { selected, importing, redirect, resolution, setResolution, navigate } = useStudioRoute(!!file)
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const scans = useMemo(() => new Map<number, Artwork>(), [file, settings])
  const [scan, setScan] = useState<Artwork>()
  const current = importing ? undefined : scans.get(resolution)
  const results = useProposals(current, entries, selected)
  const config = selected === null ? undefined : entries[selected].config
  const result = selected === null ? undefined : results[selected]
  const paths = result?.paths
  const [error, setError] = useState('')
  function importFile(selected: File) {
    reset()
    setSettings(defaults)
    setScan(undefined)
    setFile(selected)
    navigate('/explore', { replace: !importing })
  }

  useEffect(() => {
    if (!file || importing) return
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
        .catch(e => { if (!controller.signal.aborted) setError(e.message) })
        .finally(() => { if (!controller.signal.aborted) setPending(false) })
    }, 220)
    return () => { clearTimeout(timer); controller.abort() }
  }, [file, resolution, settings, scans, importing])

  function control(key: keyof typeof defaults, label: string, min: number, max: number, step: number) {
    return <label className="block mt-4">{label}
      <output className="float-right font-mono">{settings[key]}</output>
      <input type="range" aria-label={label} className="w-full" min={min} max={max} step={step} value={settings[key]}
        onChange={event => setSettings({ ...settings, [key]: event.target.valueAsNumber })} />
    </label>
  }

  if (redirect) return <Navigate to={redirect} replace />

  return <main className="grid min-h-screen md:grid-cols-[1fr_19rem]"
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
      const scanFile = event.dataTransfer.files[0]
      if (scanFile) importFile(scanFile)
    }}>
    {dragging && <div className="pointer-events-none fixed inset-3 z-10 grid place-items-center border-2 border-dashed border-[#263f35] bg-white/85 text-xl">
      Drop to {file ? 'replace' : 'import'} scan
    </div>}
    <section className="workspace">
      {!importing && scan ? !config
        ? <Gallery scan={current ?? scan} results={results} />
        : <Preview config={config} scan={current ?? scan} paths={paths} /> :
        <label className="sheet" htmlFor="scan">Drop a scan here or click to browse</label>}
    </section>
    <aside key={selected ?? (importing ? "import" : "explore")} className="p-6 md:h-screen overflow-auto bg-[#faf9f5]">
      <h1 className="font-serif text-3xl mb-5"><Link to="/">Pentimento</Link></h1>
      {importing && file && <Link className="underline" to="/explore">Resume current scan →</Link>}
      {!importing && <nav aria-label="Studio" className="flex items-center gap-2 mb-5 text-sm">
        <Link to="/" className="underline">Import</Link>
        <span aria-hidden="true">/</span>
        {selected === null ? <span aria-current="page">Explore</span> :
          <><Link to="/explore" className="underline">Explore</Link>
            <span aria-hidden="true">/</span><span aria-current="page">Refine</span></>}
      </nav>}
      {selected !== null && <Controls index={selected} />}
      {!importing && scan && selected === null && <p>Each composition starts with a random take. Pin a favorite to keep it when you generate new variations.</p>}
      <h2>Source</h2>
      <label htmlFor="scan" className="block truncate cursor-pointer underline underline-offset-4">
        {file?.name ?? 'Choose a scan'}
      </label>
      <input id="scan" className="sr-only" type="file" accept=".jpg,.jpeg,.png,.tif,.tiff"
        onChange={event => {
          const selected = event.target.files?.[0]
          if (selected) importFile(selected)
          event.target.value = ''
        }} />
      <p className="mt-2 text-stone-600">Drop a PNG, JPEG or TIFF anywhere. Default crop is centered on portrait A4.</p>
      <details className="mt-4">
        <summary className="cursor-pointer">A4 crop</summary>
        {control('scale', 'Crop scale ×', 1, 4, 0.05)}
        {control('x', 'Left to right', 0, 1, 0.01)}
        {control('y', 'Top to bottom', 0, 1, 0.01)}
        <button className="underline" onClick={() => setSettings({ ...defaults, smoothing: settings.smoothing })}>Reset crop</button>
      </details>
      <h2>Analysis</h2>
      {selected === null ? <p>Draft previews · 768 px</p> : <select aria-label="Analysis resolution" value={resolution} onChange={e => setResolution(+e.target.value)}>
        <option value="768">Draft · 768 px</option>
        <option value="1536">Interactive · 1536 px</option>
        <option value="3072">Production · 3072 px</option>
      </select>}
      {control('smoothing', 'Gaussian smoothing (σ at 768 px)', 0.25, 5, 0.25)}
      <p role="status" className="my-3">{!importing && (error || result?.error || (pending ? 'Analyzing…' :
        selected !== null ? paths ? paths.length + ' paths' : 'Drawing…' : ''))}</p>
      {selected !== null && config && <>
        <h2>Output</h2>
        {(config.generator.type === 'counterweight' || config.generator.type === 'membranes' || config.generator.type === 'moire') && <>
          <label className="block mb-2">Drawing budget (mm)
            <output className="float-right font-mono">{config.maxDrawingLength}</output>
            <input type="range" className="w-full" aria-label="Drawing budget (mm)" min={200} max={25000} step={50}
              value={config.maxDrawingLength} onChange={event => change(selected, {
                ...config, maxDrawingLength: event.target.valueAsNumber,
              })} />
          </label>
          <p className="text-xs mb-4" aria-label="Drawing length">
            {paths ? drawingLength(paths).toFixed(1) + ' mm pen-down' : 'Measuring…'} · excludes travel
          </p>
        </>}
        <label className="block mb-3">Margin (mm)
          <output className="float-right font-mono">{config.paper.margin}</output>
          <input type="range" className="w-full" aria-label="Margin (mm)" min={1} max={50} step={0.5}
            value={config.paper.margin} onChange={event => change(selected, {
              ...config, paper: { ...config.paper, margin: event.target.valueAsNumber },
            })} />
        </label>
        <label className="block mb-3">Pen width (mm)
          <output className="float-right font-mono">{config.pen.width.toFixed(2)}</output>
          <input type="range" className="w-full" aria-label="Pen width (mm)" min={0.01} max={1} step={0.01}
            value={config.pen.width} onChange={event => change(selected, {
              ...config, pen: { ...config.pen, width: event.target.valueAsNumber },
            })} />
        </label>
        <button className="bg-[#263f35] text-white w-full py-3 disabled:opacity-40"
          disabled={pending || !scan || !paths?.length || !!error}
          onClick={() => paths && download(paths, config)}>Export SVG</button>
      </>}
    </aside>
  </main>
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><Studio /></BrowserRouter>)
