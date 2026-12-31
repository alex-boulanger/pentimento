import { drawingMethods, type Experiment } from '@pentimento/engine'

// Small pen studies identify each family even before a scan is analysed.
const samples: Record<Experiment, string> = {
  Relief:
    'M1 7C8 7 9 2 14 2S20 7 27 7 M1 11C8 11 9 6 14 6S20 11 27 11 M1 15C8 15 9 10 14 10S20 15 27 15 M1 19C8 19 9 14 14 14S20 19 27 19',
  Diffusion: 'M1 12C1 5 9 9 13 4S28 1 26 9 21 15 16 18 2 20 1 12Z M5 12C5 9 11 12 16 7S25 7 21 11 6 19 5 12Z',
  Vortex: 'M1 17C2 4 22 -2 23 9 24 18 8 19 9 11 10 6 19 6 18 10 18 12 15 13 14 11 M4 13C2 24 26 21 27 5',
  Orbit: 'M2 14A12 6 -22 1 0 26 6 12 6 -22 1 0 2 14 M7 12.5A7 3.5 -22 1 0 21 7.5 7 3.5 -22 1 0 7 12.5',
  Displacement:
    'M2 2Q16 7 26 2 M2 10Q16 5 26 10 M2 18Q16 13 26 18 M4 1Q1 12 6 19 M13 1Q18 11 13 19 M24 1Q20 9 25 19',
  Refraction:
    'M1 5C8 5 10 10 14 5S21 1 27 5 M1 10C8 10 10 15 14 10S21 6 27 10 M1 15C8 15 10 20 14 15S21 11 27 15',
  Caustics: 'M1 2C16 2 13 19 27 19 M1 7C16 7 13 1 27 1 M1 13C16 13 13 6 27 6 M1 18C16 18 13 12 27 12',
  'Chromatic Moiré': 'M1 2L27 10 M1 7L27 15 M1 12L23 19 M1 10L27 2 M1 15L27 7 M5 19L27 12',
}

export function GeneratorPicker({
  value,
  onChange,
}: {
  value: Experiment
  onChange(method: Experiment): void
}) {
  return (
    <div className="generator-picker" role="group" aria-label="Generator">
      {drawingMethods.map((method) => (
        <button key={method} aria-pressed={method === value} onClick={() => onChange(method)}>
          <svg
            aria-hidden="true"
            viewBox="0 0 28 21"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
          >
            <path d={samples[method]} />
          </svg>
          {method}
        </button>
      ))}
    </div>
  )
}
