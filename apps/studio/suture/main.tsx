import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { defaultSuture, stripFrame, suture, sutureSettings, svg, type SutureMethod, type SutureOptions } from '@pentimento/engine'
import { Field } from '../src/controls'
import { readScan, study } from './study'
import './style.css'

const methods = ['local','global'] as const
const labels = { local: 'Local tangents', global: 'Whole sheet' }
const example = { image: study(), name: 'Wash study · synthetic' }
type View = 'Overlay' | 'Original' | 'Pen only'

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], {type: name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain'}))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Scan({ image }: { image: ImageData }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { ref.current!.getContext('2d')!.putImageData(image,0,0) }, [image])
  return <canvas ref={ref} width={image.width} height={image.height} aria-label="Source painting"/>
}

function Lab() {
  const [scan,setScan] = useState(example)
  const [o,setOptions] = useState(defaultSuture)
  const [view,setView] = useState<View>('Overlay')
  const [guides,setGuides] = useState(true)
  const [loading,setLoading] = useState(false)
  const [error,setError] = useState('')
  const [focus,setFocus] = useState<SutureMethod>()
  const file = useRef<HTMLInputElement>(null)
  const frame = stripFrame(o)
  const result = useMemo(() => suture(scan.image,o), [scan,o])
  const region = (width: number) => <rect x={-190} y={o.offset-width/2} width={380} height={width}
    transform={`translate(105 148.5) rotate(${o.angle})`}/>
  function update(key: keyof SutureOptions, value: number) {
    setOptions(prev => ({ ...prev, [key]: value }))
  }
  function slider(key: Exclude<keyof SutureOptions, 'length' | 'shift'>, label: string, min: number, max: number, step: number, unit='') {
    return <Field label={label} value={o[key]} min={min} max={max} step={step}
      format={v => v + unit} onChange={v => update(key,v)}/>
  }
  function position(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const offset = o.offset + frame.across(210*(e.clientX-rect.left)/rect.width,297*(e.clientY-rect.top)/rect.height)
    update('offset', Math.max(-180,Math.min(180,Math.round(offset*10)/10)))
  }
  async function load(f: File) {
    setLoading(true)
    setError('')
    try {
      setScan({ image: await readScan(f), name: f.name })
      setOptions(defaultSuture)
      setView('Overlay')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open this scan.') }
    finally { setLoading(false) }
  }
  return <>
    <header>
      <strong>Pentimento</strong><h1>Suture</h1>
      <span className="source" title={scan.name}>{scan.name}</span>
      {scan !== example && <button onClick={() => {setScan(example); setOptions(defaultSuture)}}>Use study</button>}
      <input hidden ref={file} type="file" accept="image/png,image/jpeg" onChange={e => {
        const f = e.target.files?.[0]
        if (f) load(f)
        e.target.value = ''
      }}/>
      <button className="primary" disabled={loading} onClick={() => file.current?.click()}>{loading ? 'Opening…' : 'Open scan'}</button>
    </header>
    <main>
      <article>
        <nav aria-label="Preview">
          {(['Overlay','Original','Pen only'] as const).map(v =>
            <button key={v} aria-pressed={view===v} onClick={() => setView(v)}>{v}</button>)}
          <label><input type="checkbox" checked={guides} onChange={e => setGuides(e.target.checked)}/> Guides</label>
        </nav>
        {error && <p role="alert">{error}</p>}
        <div className="studies" data-focus={!!focus}>
          {methods.filter(m => !focus || m===focus).map(method => {
            const { job, matched } = result[method]
            const name = 'suture-'+method
            return <section key={method}>
              <div className="title"><h2>{labels[method]}</h2>
                <button onClick={() => setFocus(focus ? undefined : method)}>{focus ? 'Compare' : 'Enlarge'}</button>
              </div>
              <div className="paper">
                <Scan image={scan.image}/>
                <svg viewBox="0 0 210 297" aria-label={labels[method]+' preview'}
                  onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); position(e) }}
                  onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) position(e) }}>
                  {view==='Pen only' && <rect width="210" height="297" fill="#faf8ef"/>}
                  {view==='Overlay' && <g fill="#faf8ef">{region(o.width)}</g>}
                  {view!=='Original' && job?.paths.map((path,i) => <polyline key={i} stroke="#14181a" fill="none"
                    strokeWidth={sutureSettings.pen.width} points={path.map(p => p.x+','+p.y).join(' ')}/>)}
                  {guides && <g stroke="#b53a19" fill="none" strokeWidth=".32">
                    {region(o.width)}
                    {result.limit>0 && <g strokeDasharray="1 1">{region(result.limit*2)}</g>}
                    {result.marks.map((p,i) => <circle key={i} cx={p.x} cy={p.y} r="1.25" fill="#fff2cf"/>)}
                  </g>}
                </svg>
              </div>
              <footer>
                <span>{matched} matched · {job?.paths.length ?? 0} strokes · {Math.round(job?.ink ?? 0)} mm</span>
                <button disabled={!job || loading} onClick={() => job && download(name+'.svg',svg(job.paths,sutureSettings.paper,sutureSettings.pen.width))}>SVG</button>
                <button disabled={!job || loading} onClick={() => job && download(name+'.gcode',job.gcode)}>G-code</button>
              </footer>
            </section>
          })}
        </div>
        <p role="status">{result.limit<=0 ? 'The clearance consumes the entire strip.' :
          !result.counts[0] || !result.counts[1] ? 'Missing an arrival on one bank. Move the strip or lower the threshold.' :
          !result.local.job && !result.global.job ? 'No compatible bridges fit. Check the strip width and alignment.' :
          'Drag the strip on either sheet. Circles show detected edges. Dashed lines mark pen clearance.'}</p>
      </article>
      <aside>
        <div className="title"><h2>Tape strip</h2><button onClick={() => setOptions(defaultSuture)}>Reset</button></div>
        {slider('angle','Angle',-90,90,1,'°')}
        {slider('offset','Position',-180,180,0.1,' mm')}
        {slider('width','Width',2,80,0.5,' mm')}
        {slider('allowance','Registration allowance',0,3,0.1,' mm')}
        <h2>Matching</h2>
        {slider('threshold','Pigment threshold',4,120,1)}
        {slider('continuity','Continuity',0,1,0.05)}
        {slider('tension','Tension',0,2,0.05)}
        {slider('density','Lines per flank',1,6,1)}
        {slider('bundle','Bundle width',0,8,0.25,' mm')}
        <h2>Before plotting</h2>
        <p>Use an aligned A4 portrait scan. The preview uses a centred crop. Check the original against the guides.</p>
        <p>0.2 mm pen · 1 mm margin<br/>G-code for LY DrawBot landscape.</p>
      </aside>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<Lab/>)
