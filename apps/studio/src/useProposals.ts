import { useEffect, useMemo, useReducer } from 'react'
import { wrap } from 'comlink'
import type { Composition } from '@pentimento/composition'
import type { Path } from '@pentimento/engine'
import type { Scan } from '@pentimento/renderer'
import type { tracer } from './trace.worker'
import type { Entry } from './useGallery'

export type Artwork = Scan & { features: Float32Array }
type Result = { paths?: Path[]; error?: string }

export function useProposals(scan: Artwork | undefined, entries: Entry[], selected: number | null) {
  const results = useMemo(() => new WeakMap<Composition, Result>(), [scan])
  const [, refresh] = useReducer(n => n + 1, 0)
  useEffect(() => {
    if (!scan) return
    const queue = entries.filter((e, i) => (selected === null || selected === i) && !results.has(e.config))
    const workers: Worker[] = []
    let cancelled = false
    async function run(art: Artwork) {
      const worker = new Worker(new URL('./trace.worker.ts', import.meta.url), { type: 'module' })
      workers.push(worker)
      const api = wrap<typeof tracer>(worker)
      const failed = new Promise<never>((_, reject) => {
        worker.onerror = () => reject(Error('Could not start generator.'))
      })
      try {
        await Promise.race([failed, api.setup({
          width: art.image.width, height: art.image.height,
          tangent: art.tangent, features: art.features,
        })])
        while (!cancelled && queue.length) {
          const { config } = queue.shift()!
          try {
            const paths = await Promise.race([failed, api.generate(config)])
            results.set(config, { paths })
          } catch (e) {
            results.set(config, { error: String(e) })
          }
          if (!cancelled) refresh()
        }
      } catch (e) {
        for (const { config } of queue.splice(0)) results.set(config, { error: String(e) })
        if (!cancelled) refresh()
      } finally {
        worker.terminate()
      }
    }
    const timer = setTimeout(() => {
      const slots = Math.min(2, queue.length)
      for (let i = 0; i < slots; i++) void run(scan)
    }, 100)
    return () => {
      cancelled = true
      clearTimeout(timer)
      workers.forEach(worker => worker.terminate())
    }
  }, [scan, entries, selected, results])
  return entries.map(e => results.get(e.config))
}
