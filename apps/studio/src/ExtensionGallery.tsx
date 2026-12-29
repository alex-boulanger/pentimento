import { useEffect, useMemo, useRef, useState } from 'react'
import { sutureSettings, type PlotJob, type Reserve } from '@pentimento/engine'
import type { Artwork } from './useProposals'
import { Choice, millimetres } from './controls'

export const treatments = ['Imprint', 'Hatching', 'Undercurrent', 'Transcription', 'Suture'] as const
export type Treatment = (typeof treatments)[number]
export const newTakes = () =>
  treatments.map((name) => ({ name, take: 1, kept: false, overlap: 2, variation: 0.12 }))
export type Take = ReturnType<typeof newTakes>[number]

function Preview({ source, mask, job }: { source: HTMLCanvasElement; mask?: Reserve; job?: PlotJob }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const angle = ((mask?.angle ?? 0) * Math.PI) / 180
    const c = Math.abs(Math.cos(angle)),
      s = Math.abs(Math.sin(angle))
    const w = mask ? Math.min(210, mask.length * c + mask.width * s + 18) : 210
    const h = mask ? Math.min(297, mask.length * s + mask.width * c + 18) : 297
    const x = Math.min(210 - w, Math.max(0, (mask?.x ?? 105) - w / 2))
    const y = Math.min(297 - h, Math.max(0, (mask?.y ?? 148.5) - h / 2))
    canvas.style.aspectRatio = w + '/' + h
    canvas.style.maxWidth = 'min(100%, calc(max(14rem, 50vh - 10.5rem) * ' + w / h + '))'
    function paint() {
      const scale = (canvas.clientWidth * window.devicePixelRatio) / w
      if (!scale) return
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      ctx.scale(scale, scale)
      ctx.translate(-x, -y)
      ctx.drawImage(source, 0, 0, 210, 297)
      ctx.strokeStyle = '#151515'
      ctx.lineWidth = Math.max(sutureSettings.pen.width, 0.8 / scale)
      ctx.beginPath()
      for (const path of job?.paths ?? []) {
        ctx.moveTo(path[0].x, path[0].y)
        for (const p of path) ctx.lineTo(p.x, p.y)
      }
      ctx.stroke()
    }
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    paint()
    return () => observer.disconnect()
  }, [source, mask, job])
  return <canvas ref={ref} />
}

interface Props {
  scan: Artwork
  mask: Reserve
  takes: Take[]
  jobs: (PlotJob | undefined)[]
  select(name: Treatment): void
  toggle(name: Treatment): void
  redraw(name?: Treatment): void
  edit(): void
}

export function ExtensionGallery({ scan, mask, takes, jobs, select, toggle, redraw, edit }: Props) {
  const [view, setView] = useState<'Detail' | 'Sheet'>('Detail')
  const [original, setOriginal] = useState(false)
  const source = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = scan.image.width
    canvas.height = scan.image.height
    canvas.getContext('2d')!.putImageData(scan.image, 0, 0)
    return canvas
  }, [scan])
  return (
    <div className="proposals">
      <div className="proposals-bar">
        <button className="text-button" onClick={edit}>
          Edit mask
        </button>
        <p className="mono">{takes.filter((t) => t.kept).length} kept</p>
        <Choice label="Preview area" options={['Detail', 'Sheet'] as const} value={view} onChange={setView} />
        <button className="text-button" aria-pressed={original} onClick={() => setOriginal(!original)}>
          Original
        </button>
        <button className="primary" disabled={takes.every((t) => t.kept)} onClick={() => redraw()}>
          Redraw all
        </button>
      </div>
      <div className="cards extension-cards" data-view={view}>
        {takes.map(({ name, take, kept }, i) => {
          const job = jobs[i]
          return (
            <article className="card" key={name} data-kept={kept || undefined}>
              <button
                className="thumbnail"
                aria-label={'Refine ' + name}
                data-take={take}
                onClick={() => select(name)}
              >
                <Preview
                  source={source}
                  mask={view === 'Detail' ? mask : undefined}
                  job={original ? undefined : job}
                />
                {!original && !job && <span className="pending">No strokes · Refine</span>}
              </button>
              <footer>
                <button className="card-name" onClick={() => select(name)}>
                  {name}
                </button>
                <span className="mono take-number">{take}</span>
                <button
                  className="text-button"
                  aria-label={'Keep ' + name}
                  aria-pressed={kept}
                  onClick={() => toggle(name)}
                >
                  Keep
                </button>
                <button
                  className="text-button"
                  aria-label={'Redraw ' + name}
                  disabled={kept}
                  onClick={() => redraw(name)}
                >
                  Redraw
                </button>
              </footer>
              <p className="mono take-number">
                {job && job.paths.length + ' paths · ' + millimetres(job.ink)}
              </p>
            </article>
          )
        })}
      </div>
    </div>
  )
}
