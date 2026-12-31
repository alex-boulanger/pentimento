import { invoke } from '@tauri-apps/api/core'
import type { Reserve } from '@pentimento/engine'
import { useEffect, useRef, useState } from 'react'

type Status = {
  phase: 'checking' | 'missing' | 'downloading' | 'ready' | 'running' | 'error'
  total: number
  received?: number
  message?: string
}

async function command(lama: string, data = new ArrayBuffer(1), mask?: Reserve) {
  return invoke<ArrayBuffer>('analyze', data, { headers: { 'x-settings': JSON.stringify({ lama, mask }) } })
}
async function control(action: string): Promise<Status> {
  return JSON.parse(new TextDecoder().decode(await command(action)))
}

export function useLaMa(file: File, mask: Reserve, onReady: () => void) {
  const [cached, setCached] = useState<{ file: File; key: string; image: ImageData }>()
  const key = JSON.stringify(mask)
  const [status, setStatus] = useState<Status>()
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef(0)
  const image = cached?.file === file && cached.key === key ? cached.image : undefined
  useEffect(() => {
    return () => {
      request.current++
    }
  }, [file, key])
  useEffect(() => {
    if (status) dialog.current?.showModal()
  }, [!!status])

  async function begin(download = false) {
    if (image) {
      onReady()
      return
    }
    const token = ++request.current
    setStatus({ phase: 'checking', total: 0 })
    try {
      let next = await control(download ? 'download' : 'check')
      while (token === request.current) {
        if (next.phase === 'ready') {
          setStatus({ ...next, phase: 'running' })
          const bytes = await command('run', await file.arrayBuffer(), mask)
          if (token !== request.current) return
          const prediction = new ImageData(new Uint8ClampedArray(bytes), 543, 768)
          setCached({ file, key, image: prediction })
          onReady()
          setStatus(undefined)
          return
        }
        setStatus(next)
        if (next.phase !== 'downloading') return
        await new Promise((resolve) => setTimeout(resolve, 300))
        next = await control('status')
      }
    } catch (e) {
      if (token === request.current) setStatus({ phase: 'error', total: 0, message: String(e) })
    }
  }
  function cancel() {
    request.current++
    if (status?.phase === 'downloading' || status?.phase === 'checking')
      void control('cancel').catch(() => {})
    setStatus(undefined)
  }
  const received = status?.received ?? 0
  const mb = (n: number) => Math.round(n / 1e6) + ' MB'
  const modal = status && (
    <dialog
      ref={dialog}
      className="generation-dialog lama-dialog"
      aria-labelledby="lama-title"
      onCancel={cancel}
    >
      <div>
        <h2 id="lama-title">
          {status.phase === 'missing'
            ? 'Download LaMa?'
            : status.phase === 'downloading'
              ? 'Downloading LaMa'
              : status.phase === 'running'
                ? 'Reconstructing the mask'
                : status.phase === 'error'
                  ? 'LaMa unavailable'
                  : 'Checking LaMa'}
        </h2>
        {status.phase === 'missing' && (
          <p>
            Download the {mb(status.total)} model from Hugging Face once. Studio caches it on this Mac for
            offline use. Your scan stays on this device.
          </p>
        )}
        {status.phase === 'downloading' && (
          <>
            <progress aria-label="Model download" value={received} max={status.total} />
            <p role="status">
              {mb(received)} of {mb(status.total)} · {Math.floor((received * 100) / status.total)}%
            </p>
          </>
        )}
        {status.phase === 'running' && (
          <>
            <progress aria-label="Reconstructing" />
            <p>LaMa is estimating the missing paint locally.</p>
          </>
        )}
        {status.phase === 'error' && <p role="alert">{status.message}</p>}
        <footer>
          <button className="text-button" onClick={cancel}>
            Cancel
          </button>
          {status.phase === 'missing' && (
            <button className="primary" onClick={() => begin(true)}>
              Download LaMa
            </button>
          )}
          {status.phase === 'error' && (
            <button className="primary" onClick={() => begin()}>
              Retry
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
  return { prediction: image, modal, reconstruct: () => begin() }
}

// Only the selected area is displayed. The source scan remains unchanged.
export function paintPrediction(ctx: CanvasRenderingContext2D, image: ImageData, mask: Reserve) {
  const source = document.createElement('canvas')
  source.width = image.width
  source.height = image.height
  source.getContext('2d')!.putImageData(image, 0, 0)
  ctx.save()
  ctx.setTransform(ctx.canvas.width / 210, 0, 0, ctx.canvas.height / 297, 0, 0)
  ctx.translate(mask.x, mask.y)
  ctx.rotate((mask.angle * Math.PI) / 180)
  ctx.beginPath()
  ctx.rect(-mask.length / 2, -mask.width / 2, mask.length, mask.width)
  ctx.clip()
  ctx.setTransform(ctx.canvas.width / 210, 0, 0, ctx.canvas.height / 297, 0, 0)
  ctx.drawImage(source, 0, 0, 210, 297)
  ctx.restore()
}
