import { useEffect } from 'react'
import { create } from 'zustand'
import { kinds, proposal, type Composition } from '@pentimento/composition'

export type Entry = { config: Composition; kept: boolean }
type History = { past: Composition[]; future: Composition[]; key?: string; at: number }

function randomTake(previous = 0) {
  let take: number
  do {
    take = crypto.getRandomValues(new Uint32Array(1))[0]
  } while (!take || take === previous)
  return take
}

function fresh() {
  return kinds.map(kind => ({ config: proposal(kind, randomTake()), kept: false }))
}
const blank = (): History[] => kinds.map(() => ({ past: [], future: [], at: 0 }))

interface Gallery {
  entries: Entry[]
  history: History[]
  reset(): void
  toggle(index: number): void
  /** Record a change. Changes to the same key within a moment merge into one undo step. */
  change(index: number, config: Composition, key?: string): void
  shuffle(index?: number): void
  restore(index: number): void
  undo(index: number): void
  redo(index: number): void
}

export const useGallery = create<Gallery>((set, get) => {
  function record(index: number, config: Composition, key?: string) {
    const { entries, history } = get()
    const now = performance.now()
    const h = history[index]
    const merge = key !== undefined && key === h.key && now - h.at < 900
    set({
      entries: entries.map((e, i) => i === index ? { ...e, config } : e),
      history: history.map((x, i) => i !== index ? x : {
        past: merge ? x.past : [...x.past.slice(-99), entries[index].config],
        future: [], key, at: now,
      }),
    })
  }
  return {
    entries: fresh(),
    history: blank(),
    reset: () => set({ entries: fresh(), history: blank() }),
    toggle: index => set(({ entries }) => ({
      entries: entries.map((e, i) => i === index ? { ...e, kept: !e.kept } : e),
    })),
    change: record,
    shuffle: index => {
      const { entries } = get()
      if (index !== undefined) {
        if (!entries[index].kept) record(index, { ...entries[index].config, take: randomTake(entries[index].config.take) })
        return
      }
      set({
        entries: entries.map(e => e.kept ? e : { ...e, config: { ...e.config, take: randomTake(e.config.take) } }),
        history: blank(),
      })
    },
    restore: index => {
      const { config } = get().entries[index]
      record(index, { ...proposal(config.generator.type, config.take), paper: config.paper, pen: config.pen })
    },
    undo: index => {
      const { entries, history } = get()
      const h = history[index]
      if (!h.past.length) return
      set({
        entries: entries.map((e, i) => i === index ? { ...e, config: h.past.at(-1)! } : e),
        history: history.map((x, i) => i !== index ? x :
          { past: x.past.slice(0, -1), future: [entries[index].config, ...x.future], at: 0 }),
      })
    },
    redo: index => {
      const { entries, history } = get()
      const h = history[index]
      if (!h.future.length) return
      set({
        entries: entries.map((e, i) => i === index ? { ...e, config: h.future[0] } : e),
        history: history.map((x, i) => i !== index ? x :
          { past: [...x.past, entries[index].config], future: x.future.slice(1), at: 0 }),
      })
    },
  }
})

/** Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z for the open proposal, outside text fields. */
export function useUndoKeys(index: number) {
  const { undo, redo } = useGallery()
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return
      e.preventDefault()
      if (e.shiftKey) redo(index); else undo(index)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [index, undo, redo])
}
