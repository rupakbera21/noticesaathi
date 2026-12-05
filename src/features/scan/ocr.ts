import type { ScanOptions } from './extract'
import { type ScanLanguage, type SourceLine, ScanError } from './model'
import { untilAborted, canvasBlob } from './canvas'

const OCR_LANGUAGES: Record<ScanLanguage, string[]> = {
  en: ['eng'],
  hi: ['hin', 'eng'],
  bn: ['ben', 'eng'],
}
type OcrResult = {
  type: 'result'
  text: string
  lines: Array<{
    text: string
    confidence: number
    box: { x0: number; y0: number; x1: number; y1: number }
  }>
}
type WorkerMessage = OcrResult | { type: 'ready' | 'error' } | { type: 'progress'; status: string }

export function createOcrSession(options: ScanOptions) {
  const worker = new Worker('/ocr-v1/ocr-controller.js', { name: 'notice-ocr' })
  let currentPage: number | undefined
  let total: number | undefined
  const terminate = () => worker.terminate()
  const request = <T extends WorkerMessage['type']>(
    receiveType: T,
    data: object,
    timeoutMs: number
  ): Promise<Extract<WorkerMessage, { type: T }> | WorkerMessage> =>
    new Promise((resolve, reject) => {
      const finish = (error?: unknown, reply?: WorkerMessage) => {
        clearTimeout(timer)
        worker.removeEventListener('message', receive)
        worker.removeEventListener('error', failure)
        worker.removeEventListener('messageerror', failure)
        options.signal.removeEventListener('abort', cancel)
        if (reply) resolve(reply)
        else reject(error)
      }
      const failure = () => finish(new ScanError('engine'))
      const cancel = () => finish(options.signal.reason)
      const receive = ({ data: reply }: MessageEvent<WorkerMessage>) => {
        if (reply.type === 'progress') {
          if (reply.status === 'loading language traineddata' && currentPage !== undefined) {
            options.progress({ stage: 'language', page: currentPage, total })
          }
        } else if (reply.type === 'error') {
          failure()
        } else if (reply.type === receiveType) {
          finish(undefined, reply)
        }
      }
      const timer = setTimeout(failure, timeoutMs)
      worker.addEventListener('message', receive)
      worker.addEventListener('error', failure)
      worker.addEventListener('messageerror', failure)
      options.signal.addEventListener('abort', cancel, { once: true })
      if (options.signal.aborted) cancel()
      else {
        try {
          worker.postMessage(data)
        } catch {
          failure()
        }
      }
    })
  let ready: Promise<WorkerMessage> | undefined
  return {
    terminate,
    async read(canvas: HTMLCanvasElement, page: number, pageCount: number) {
      currentPage = page
      total = pageCount
      if (!ready) {
        options.progress({ stage: 'language', page, total })
        ready = request(
          'ready',
          { type: 'init', languages: OCR_LANGUAGES[options.language] },
          120_000
        )
      }
      await ready
      options.progress({ stage: 'reading', page, total })
      const image = await untilAborted(canvasBlob(canvas, 'image/png'), options.signal)
      const result = await request('result', { type: 'read', image }, 90_000)
      if (result.type !== 'result') throw new ScanError('engine')
      return recognizedLines(result, canvas.width, canvas.height)
    },
  }
}

function recognizedLines(result: OcrResult, width: number, height: number): SourceLine[] {
  return result.lines.length
    ? result.lines.map(({ text, confidence, box }) => ({
        text,
        confidence,
        box: {
          x: box.x0 / width,
          y: box.y0 / height,
          w: (box.x1 - box.x0) / width,
          h: (box.y1 - box.y0) / height,
        },
      }))
    : result.text
        .trim()
        .split(/\r?\n/)
        .filter(s => s.trim())
        .map(text => ({ text }))
}
