import { useEffect, useRef, useState } from 'react'
import { registry, type Composition } from '@pentimento/composition'
import type { Path } from '@pentimento/engine'
import { draw, type Scan } from '@pentimento/renderer'
import { Link } from 'react-router'
import { refineUrl } from './navigation'
import { useGallery } from './useGallery'

export type Result = { paths?: Path[]; error?: string } | undefined

export function Thumbnail({ scan, paths, config }: { scan: Scan; paths?: Path[]; config: Composition }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    draw(ref.current!, scan.image, paths ?? [], config.paper, config.pen.width, true)
  }, [scan, paths, config])
  return <canvas ref={ref} />
}

export function Proposals({ scan, results }: { scan: Scan; results: Result[] }) {
  const { entries, toggle, shuffle } = useGallery()
  const [alone, setAlone] = useState(false)
  const ready = results.filter(r => r?.paths).length
  const keptCount = entries.filter(e => e.kept).length
  return <div className="proposals">
    <h1 className="sr-only">Proposals</h1>
    <div className="proposals-bar">
      <p role="status" className="mono">{ready < entries.length ? `${ready}/${entries.length}` : keptCount ? `${keptCount} kept` : ''}</p>
      <button className="text-button" aria-pressed={alone} onClick={() => setAlone(!alone)}>Original</button>
      <button className="primary" disabled={keptCount === entries.length} onClick={() => shuffle()}>Redraw all</button>
    </div>
    <div className="cards">
      {entries.map(({ config, kept }, i) => {
        const { name } = registry[config.generator.type]
        const result = results[i]
        return <article key={name} className="card" data-kept={kept || undefined}>
          <Link className="thumbnail" data-take={config.take} aria-label={'Refine ' + name} to={refineUrl(config.generator.type)}>
            <Thumbnail scan={scan} config={config} paths={alone ? undefined : result?.paths} />
            {!alone && (!result || !result.paths?.length) &&
              <span className="pending">{result?.error ?? (result ? 'No lines' : 'Drawing')}</span>}
          </Link>
          <footer>
            <Link className="card-name" to={refineUrl(config.generator.type)}>{name}</Link>
            <span className="mono take-number">{config.take}</span>
            <button className="text-button" aria-label={'Keep ' + name} aria-pressed={kept} onClick={() => toggle(i)}>Keep</button>
            <button className="text-button" aria-label={'Redraw ' + name} disabled={kept} onClick={() => shuffle(i)}>Redraw</button>
          </footer>
        </article>
      })}
    </div>
  </div>
}
