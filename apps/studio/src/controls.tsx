import type { CSSProperties, ReactNode } from 'react'

interface FieldProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  format?: (value: number) => string
  onChange(value: number): void
}

export function Field({ label, value, min, max, step, format = String, onChange }: FieldProps) {
  return <label className="field">
    <span>{label}</span>
    <output>{format(value)}</output>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
      style={{ '--fill': (value - min) / (max - min) * 100 + '%' } as CSSProperties}
      onChange={event => onChange(event.target.valueAsNumber)} />
  </label>
}

interface ChoiceProps<T extends string> {
  label: string
  options: readonly T[]
  value: T
  names?: Partial<Record<NoInfer<T>, string>>
  onChange(value: NoInfer<T>): void
}

/** A row of mutually exclusive buttons; the pressed one is the current choice. */
export function Choice<T extends string>({ label, options, value, names, onChange }: ChoiceProps<T>) {
  return <div className="choice" role="group" aria-label={label}>
    {options.map(option => <button key={option} aria-pressed={option === value}
      onClick={() => onChange(option)}>{names?.[option] ?? option}</button>)}
  </div>
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return <section className="group">
    <header><h2>{title}</h2>{aside}</header>
    {children}
  </section>
}

export const millimetres = (mm: number) => mm >= 1000 ? (mm / 1000).toFixed(2) + ' m' : Math.round(mm) + ' mm'

