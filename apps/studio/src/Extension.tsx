import { useRef, useState, type PointerEvent } from 'react'
import {
  detectReserve,
  reserveAxes,
  sutureSettings,
  defaultSuture,
  type Point,
  type Reserve,
} from '@pentimento/engine'
import { Field, Section } from './controls'
import { Sheet } from './Sheet'
import type { Artwork } from './useProposals'
import { useLaMa } from './LaMa'
import { Perception } from './Perception'

export type ExtensionStage = 'Mask' | 'Draw' | 'Plot'

const initial: Reserve = {
  x: 105,
  y: 148.5,
  width: 80,
  length: 140,
  angle: -90,
}
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const corners = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
]

function fits(m: Reserve) {
  const { rotate } = reserveAxes(m.angle)
  return corners.every(([i, j]) => {
    const p = rotate((i * m.length) / 2, (j * m.width) / 2)
    return Math.abs(m.x + p.x - 105) <= 105 && Math.abs(m.y + p.y - 148.5) <= 148.5
  })
}

type Drag = { start: Point; mask: Reserve; action: string }
function MaskEditor({
  scan,
  mask,
  change,
  detect,
  finish,
  inset,
  other,
  painting,
}: {
  scan: Artwork
  mask: Reserve
  change(m: Reserve): void
  detect: boolean
  finish(message: string): void
  inset: number
  other?: Reserve
  painting: boolean
}) {
  const drag = useRef<Drag | undefined>(undefined)
  const local = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) * 210) / r.width,
      y: ((e.clientY - r.top) * 297) / r.height,
    }
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    const start = local(e)
    if (detect) {
      e.stopPropagation()
      const m = detectReserve(scan.image, start)
      if (m) change(m)
      finish(m ? '' : 'No enclosed white rectangle found. Adjust the mask manually.')
      return
    }
    const action = (e.target as SVGElement).dataset.action
    if (!action) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { start, mask, action }
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    e.stopPropagation()
    const { start, mask: m, action } = drag.current
    const p = local(e)
    const dx = p.x - start.x,
      dy = p.y - start.y
    if (action === 'move') {
      change({ ...m, x: clamp(m.x + dx, 0, 210), y: clamp(m.y + dy, 0, 297) })
    } else if (action === 'rotate') {
      const turn = Math.atan2(p.y - m.y, p.x - m.x) - Math.atan2(start.y - m.y, start.x - m.x)
      const angle = m.angle + (turn * 180) / Math.PI
      change({ ...m, angle: ((angle + 540) % 360) - 180 })
    } else {
      const [i, j] = corners[Number(action)]
      const { project, rotate } = reserveAxes(m.angle)
      const { u, v } = project(dx, dy)
      const length = clamp(m.length + i * u, 6, 297),
        width = clamp(m.width + j * v, 6, 210)
      const shift = rotate((i * (length - m.length)) / 2, (j * (width - m.width)) / 2)
      change({ ...m, length, width, x: m.x + shift.x, y: m.y + shift.y })
    }
  }
  const colour = painting ? '#9b3c18' : '#115562'
  const a = mask.length / 2,
    b = mask.width / 2
  return (
    <svg
      className="mask-editor"
      viewBox="0 0 210 297"
      aria-label="Mask selection"
      data-detect={detect}
      onPointerDown={down}
      onPointerMove={move}
      onLostPointerCapture={() => {
        drag.current = undefined
      }}
    >
      {other && (
        <rect
          pointerEvents="none"
          transform={`translate(${other.x} ${other.y}) rotate(${other.angle})`}
          x={-other.length / 2}
          y={-other.width / 2}
          width={other.length}
          height={other.width}
          stroke={painting ? '#115562' : '#9b3c18'}
          strokeWidth=".55"
          fill="none"
        />
      )}
      <g
        style={{ '--handle': colour } as React.CSSProperties}
        transform={`translate(${mask.x} ${mask.y}) rotate(${mask.angle})`}
      >
        <rect
          data-action="move"
          x={-a}
          y={-b}
          width={2 * a}
          height={2 * b}
          fill={colour + '10'}
          stroke={colour}
          strokeWidth=".55"
          style={{ cursor: 'move' }}
        />
        {a > inset && b > inset && (
          <rect
            pointerEvents="none"
            x={-a + inset}
            y={-b + inset}
            width={2 * (a - inset)}
            height={2 * (b - inset)}
            fill="none"
            stroke={colour}
            strokeDasharray="1.5 1"
            strokeWidth=".25"
          />
        )}
        <path d={`M${a} 0h9`} stroke={colour} strokeWidth=".45" />
        <circle data-action="rotate" className="rotate" cx={a + 9} r="2.7" />
        {corners.map(([i, j], k) => (
          <circle key={k} data-action={k} cx={a * i} cy={b * j} r="2.3" />
        ))}
      </g>
    </svg>
  )
}

interface Props {
  scan: Artwork
  file: File
  step: ExtensionStage
  setStep(step: ExtensionStage): void
  open(): void
}

export function Extension({ scan, file, step, setStep, open }: Props) {
  const [reserve, setReserve] = useState(initial)
  const [ink, setInk] = useState<Reserve>({ ...initial, x: 57, y: 82, length: 76, width: 56, angle: 0 })
  const [restore, setRestore] = useState(true)
  const [overpaint, setOverpaint] = useState(false)
  const [editInk, setEditInk] = useState(false)
  const painting = overpaint && (!restore || editInk)
  const mask = painting ? ink : reserve
  const setMask = painting ? setInk : setReserve
  const selected = restore || overpaint
  const { prediction, modal, reconstruct } = useLaMa(file, reserve, () => setStep('Draw'))
  const [allowance, setAllowance] = useState(defaultSuture.allowance)
  const [detect, setDetect] = useState(false)
  const [message, setMessage] = useState('')
  const inset = allowance + sutureSettings.pen.width / 2
  const validArea = (m: Reserve) => fits(m) && Math.min(m.width, m.length) > 2 * inset
  const valid = (!restore || validArea(reserve)) && (!overpaint || validArea(ink))
  function finish(text: string) {
    setDetect(false)
    setMessage(text)
  }
  function adjust(key: keyof Reserve, min: number, max: number, label: string) {
    return (
      <Field
        label={label}
        value={mask[key]}
        min={min}
        max={max}
        step={0.1}
        format={(v) => v.toFixed(1) + (key === 'angle' ? '°' : ' mm')}
        onChange={(v) => setMask({ ...mask, [key]: v })}
      />
    )
  }

  if (step !== 'Mask' && (!restore || prediction))
    return (
      <Perception
        file={file.name}
        scan={scan}
        mask={restore ? reserve : undefined}
        ink={overpaint ? ink : undefined}
        allowance={allowance}
        prediction={restore ? prediction : undefined}
        step={step}
        setStep={setStep}
      />
    )
  return (
    <div className="scan-stage">
      {modal}
      <Sheet
        scan={scan}
        config={sutureSettings}
        mode="together"
        measured
        overlay={
          selected && (
            <MaskEditor
              painting={painting}
              other={restore && overpaint ? (painting ? reserve : ink) : undefined}
              scan={scan}
              mask={mask}
              detect={detect}
              finish={finish}
              change={(m) => {
                setMessage('')
                setMask(m)
              }}
              inset={inset}
            />
          )
        }
      >
        <div className="sheet-bar">
          <span>
            {!selected
              ? 'Whole sheet · original scan'
              : detect
                ? 'Click inside the white rectangle.'
                : 'Drag to move · Corners resize · Round handle rotates'}
          </span>
        </div>
      </Sheet>
      <aside className="inspector">
        <div className="inspector-body">
          <header className="inspector-head">
            <h1>Mask</h1>
            <button className="text-button" onClick={open}>
              Replace scan
            </button>
          </header>
          <Section title="Ink areas">
            <div className="mask-options">
              <label className="check">
                <input
                  type="checkbox"
                  checked={restore}
                  onChange={(e) => {
                    setRestore(e.target.checked)
                    setEditInk(!e.target.checked)
                    finish('')
                  }}
                />
                Reconstruct blank area
              </label>
              {restore && overpaint && (
                <button
                  className="text-button"
                  aria-pressed={!painting}
                  onClick={() => {
                    setEditInk(false)
                    finish('')
                  }}
                >
                  Edit reserve
                </button>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={overpaint}
                  onChange={(e) => {
                    setOverpaint(e.target.checked)
                    setEditInk(e.target.checked)
                    finish('')
                  }}
                />
                Draw on paint
              </label>
              {restore && overpaint && (
                <button
                  className="text-button"
                  aria-pressed={painting}
                  onClick={() => {
                    setEditInk(true)
                    finish('')
                  }}
                >
                  Edit paint
                </button>
              )}
            </div>
            <p className="mask-note">
              {restore
                ? overpaint
                  ? 'LaMa fills the teal reserve. The pen draws in both rectangles.'
                  : 'LaMa fills the reserve. The pen draws inside it.'
                : overpaint
                  ? 'Draw inside the orange rectangle using the original scan.'
                  : 'Draw across the whole sheet using the original scan.'}
            </p>
          </Section>
          {selected && (
            <>
              <Section
                title={painting ? 'Paint rectangle' : 'Reserve rectangle'}
                aside={
                  <button
                    className="text-button"
                    onClick={() => {
                      setMask(initial)
                      finish('')
                    }}
                  >
                    Reset
                  </button>
                }
              >
                {!painting && (
                  <button
                    className="text-button"
                    aria-pressed={detect}
                    onClick={() => {
                      setMessage('')
                      setDetect(!detect)
                    }}
                  >
                    {detect ? 'Cancel detection' : 'Detect white area'}
                  </button>
                )}
                {message && <p role="status">{message}</p>}
                {adjust('length', 6, 297, 'Length')}
                {adjust('width', 6, 210, 'Width')}
                {adjust('angle', -180, 180, 'Angle')}
              </Section>
              <Section title="Centre">
                {adjust('x', 0, 210, 'X')}
                {adjust('y', 0, 297, 'Y')}
              </Section>
              <Section title="Pen clearance">
                <Field
                  label="Registration allowance (mm)"
                  value={allowance}
                  min={0}
                  max={3}
                  step={0.1}
                  onChange={setAllowance}
                />
                <p className="mask-note">
                  The dashed inset includes the pen’s 0.1 mm radius. Check the centred A4 crop before
                  continuing.
                </p>
              </Section>
            </>
          )}
        </div>
        <footer className="dock">
          <div className="dock-facts">
            {valid
              ? restore
                ? 'LaMa · Local reconstruction'
                : 'Original scan · No reconstruction'
              : 'Keep both the selection and clearance inside the sheet.'}
          </div>
          <button
            className="primary block"
            disabled={!valid || detect}
            onClick={() => (restore ? reconstruct() : setStep('Draw'))}
          >
            {restore && overpaint ? 'Use both masks' : selected ? 'Use mask' : 'Use whole sheet'}
          </button>
        </footer>
      </aside>
    </div>
  )
}
