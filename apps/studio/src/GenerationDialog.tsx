import { useEffect, useRef } from 'react'

export type Generation = 'intervention' | 'extension'

interface Props {
  dropped?: File
  choose(type: Generation): void
  cancel(): void
}

export function GenerationDialog({ dropped, choose, cancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="generation-dialog" ref={ref} aria-labelledby="generation-title"
    onCancel={cancel} onClick={e => { if (e.target === e.currentTarget) cancel() }}>
    <div>
      <h2 id="generation-title">Choose a generation type</h2>
      {dropped && <p>{dropped.name}</p>}
      <button onClick={() => choose('intervention')}>
        <svg viewBox="0 0 56 68" aria-hidden="true">
          <path fill="currentColor" opacity=".27" d="M12 5Q-4 18 13 40T47 59Q57 43 40 22T12 5"/>
          {[0,1,2,3,4].map(i => <circle key={i} cx={24+i} cy="32" r={19-i*3} fill="none" stroke="currentColor"/>)}
        </svg>
        <span><strong>Intervention</strong>Explore eight generators across the painting.</span>
      </button>
      <button onClick={() => choose('extension')}>
        <svg viewBox="0 0 56 68" aria-hidden="true">
          <path fill="currentColor" opacity=".27" d="M12 5Q-4 18 13 40T47 59Q57 43 40 22T12 5"/>
          <g transform="rotate(22 28 34)" stroke="currentColor">
            <rect x="14" y="12" width="28" height="44" fill="var(--raised)" strokeDasharray="3 2"/>
            {[0,4,8].map(i => <path key={i} d={`M14 ${20+i} q18 0 28 20`} fill="none"/>)}
          </g>
        </svg>
        <span><strong>Extension <small className="ai-tag">AI</small></strong>Draw over paint, reconstruct a blank area with LaMa, or combine both.</span>
      </button>
      <button className="text-button" onClick={cancel}>Cancel</button>
    </div>
  </dialog>
}
