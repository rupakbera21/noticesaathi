import { ScanError } from './model'

const MAX_EDGE = 2450
const MAX_CANVAS_PIXELS = 4_800_000

export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal, abort?: () => void) {
  return new Promise<T>((resolve, reject) => {
    const cancel = () => {
      abort?.()
      reject(signal.reason)
    }
    if (signal.aborted) {
      void promise.catch(() => {})
      return cancel()
    }
    signal.addEventListener('abort', cancel, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

export function canvasBlob(canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png') {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new ScanError('corrupt'))), type, 0.76)
  )
}

export function newCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(width))
  canvas.height = Math.max(1, Math.floor(height))
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new ScanError('engine')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return { canvas, ctx }
}

export const boundedScale = (w: number, h: number, preferred = 1) =>
  Math.min(preferred, MAX_EDGE / Math.max(w, h), Math.sqrt(MAX_CANVAS_PIXELS / (w * h)))
