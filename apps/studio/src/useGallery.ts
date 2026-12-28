import { create } from 'zustand'
import { kinds, proposal, type Composition } from '@pentimento/composition'

export type Entry = { config: Composition; pinned: boolean }
function randomTake(previous = 0) {
  let take: number
  do {
    take = crypto.getRandomValues(new Uint32Array(1))[0]
  } while (!take || take === previous)
  return take
}

function fresh() {
  return kinds.map(kind => ({ config: proposal(kind, randomTake()), pinned: false }))
}

interface Gallery {
  entries: Entry[]
  reset(): void
  toggle(index: number): void
  change(index: number, config: Composition): void
  shuffle(index?: number): void
}

export const useGallery = create<Gallery>(set => ({
  entries: fresh(),
  reset: () => set({ entries: fresh() }),
  toggle: index => set(({ entries }) => ({
    entries: entries.map((e, i) => i === index ? { ...e, pinned: !e.pinned } : e),
  })),
  change: (index, config) => set(({ entries }) => ({
    entries: entries.map((e, i) => i === index ? { ...e, config } : e),
  })),
  shuffle: index => set(({ entries }) => ({
    entries: entries.map((e, i) => e.pinned || (index !== undefined && i !== index)
      ? e : { ...e, config: { ...e.config, take: randomTake(e.config.take) } }),
  })),
}))
