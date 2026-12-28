import { useEffect, useRef, useState } from 'react'
import { common, composition, registry, spatial, type Composition } from '@pentimento/composition'
import type { Path } from '@pentimento/engine'
import { draw, type Scan } from '@pentimento/renderer'
import { Link } from 'react-router'
import { refineUrl } from './navigation'
import { useGallery } from './useGallery'

function Thumbnail({ scan, paths, config }: { scan: Scan; paths?: Path[]; config: Composition }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    draw(ref.current!, scan.image, paths ?? [], config.paper, config.pen.width, true)
  }, [scan, paths, config])
  return <canvas ref={ref} />
}

interface Props {
  scan: Scan
  results: ({ paths?: Path[]; error?: string } | undefined)[]
}

export function Gallery({ scan, results }: Props) {
  const { entries, toggle, shuffle } = useGallery()
  const [original, setOriginal] = useState(false)
  return <div className="explore">
    <header>
      <h1 className="font-serif text-2xl">Explore</h1>
      <button aria-pressed={original} onClick={() => setOriginal(!original)}>
        {original ? 'Show proposals' : 'Show original'}
      </button>
      <button className="primary" disabled={entries.every(e => e.pinned)} onClick={() => shuffle()}>
        New variations
      </button>
    </header>
    <div className="cards">
      {entries.map(({ config, pinned }, i) => {
        const { name, description } = registry[config.generator.type]
        const result = results[i]
        return <article key={name}>
          <Link className="thumbnail" data-take={config.take} title={description + " · Take " + config.take} aria-label={'Refine ' + name} to={refineUrl(config.generator.type)}>
            <Thumbnail scan={scan} config={config} paths={original ? undefined : result?.paths} />
            {!original && (!result || !result.paths?.length) &&
              <span>{result?.error ?? (result ? 'No marks' : 'Drawing…')}</span>}
          </Link>
          <footer>
            <Link className="font-serif text-lg" to={refineUrl(config.generator.type)}>{name}</Link>
            <button aria-label={'Pin ' + name} aria-pressed={pinned} onClick={() => toggle(i)}>{pinned ? 'Pinned' : 'Pin'}</button>
            <button aria-label={'Regenerate ' + name} disabled={pinned} onClick={() => shuffle(i)}>↻</button>
          </footer>
        </article>
      })}
    </div>
  </div>
}

export function Controls({ index }: { index: number }) {
  const { entries, toggle, change, shuffle } = useGallery()
  const { config, pinned } = entries[index]
  const { generator } = config
  const spec = registry[generator.type]
  function sliders(controls: typeof spec.controls | typeof common | typeof spatial, shared: boolean) {
    const values: Record<string, unknown> = shared ? config : generator.params
    const limited = generator.type === 'counterweight' || generator.type === 'membranes'
    return Object.entries(controls).filter(([key]) => key !== 'shape' && !(limited && key === 'density')).map(([key, { label, min, max, step }]) =>
      <label key={key} className="block mt-3">{label}
        <output className="float-right font-mono">{Number(values[key])}</output>
        <input aria-label={label} type="range" className="w-full" min={min} max={max} step={step}
          value={Number(values[key])} onChange={event => {
            const value = event.target.valueAsNumber
            change(index, composition.parse(shared ? { ...config, [key]: value } :
              { ...config, generator: { ...generator, params: { ...generator.params, [key]: value } } }))
          }} />
      </label>)
  }
  return <section className="refine" data-generator={generator.type}>
    <div className="flex justify-between">
      <nav aria-label="Switch generator" className="flex items-center gap-2">
        {[-1, 1].map(step => {
          const kind = entries[(index + step + entries.length) % entries.length].config.generator.type
          return <Link key={step} to={refineUrl(kind)} className="px-1 text-lg"
            aria-label={step < 0 ? 'Previous generator' : 'Next generator'}
            title={registry[kind].name}>{step < 0 ? '‹' : '›'}</Link>
        })}
      </nav>
      <button aria-pressed={pinned} onClick={() => toggle(index)}>{pinned ? 'Pinned' : 'Pin'}</button>
    </div>
    <h3 className="font-serif text-2xl mt-4">{spec.name}</h3>
    <p>{spec.description}</p>
    <div className="flex gap-2 items-center mt-4">
      <label htmlFor="take">Take</label>
      <input id="take" className="min-w-0 flex-1 border border-stone-300 px-2 py-1 font-mono" type="number"
        min={1} max={4294967295} value={config.take} onChange={event => {
          const take = event.target.valueAsNumber
          if (event.target.validity.valid && Number.isInteger(take)) change(index, { ...config, take })
        }} />
      <button disabled={pinned} onClick={() => shuffle(index)}>Randomize</button>
    </div>
    {sliders(common, true)}
    {spec.supportsSpatial && <>
      <h2>Spatial response</h2>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={config.spatialEnabled}
          onChange={event => change(index, { ...config, spatialEnabled: event.target.checked })} />
        Use intervention field
      </label>
      {config.spatialEnabled ? <>
        {sliders(spatial, true)}
        <p className="text-xs text-stone-600">Negative bias favors dark washes. Positive bias favors light areas. Lower protection to allow more ink over paint.</p>
      </> : <p className="text-xs mt-2">Using the original generator response.</p>}
    </>}
    <h2>{spec.name}</h2>
    {generator.type === 'counterweight' && <label className="block">Shape
      <select aria-label="Shape" value={generator.params.shape}
        onChange={event => change(index, { ...config, generator: {
          ...generator, params: { ...generator.params, shape: Number(event.target.value) },
        } })}>
        {['Circles', 'Arcs', 'Triangles', 'Segments'].map((name, i) => <option key={name} value={i}>{name}</option>)}
      </select>
    </label>}
    {sliders(spec.controls, false)}
  </section>
}
