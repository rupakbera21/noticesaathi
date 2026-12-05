import {
  imageSize,
  isReadable,
  MAX_FILE_BYTES,
  ScanError,
  sniffNotice,
  type ScanDocument,
  type ScanLanguage,
  type SourcePage,
  type SourceLine,
} from './model'
import { boundedScale, canvasBlob, newCanvas, untilAborted } from './canvas'
import { createOcrSession } from './ocr'

export type ScanProgress = {
  stage: 'opening' | 'language' | 'reading' | 'review'
  page?: number
  total?: number
}
export type ScanOptions = {
  language: ScanLanguage
  signal: AbortSignal
  progress: (progress: ScanProgress) => void
  forcePage?: number
  rotation?: number
  existing?: ScanDocument
}

export type ReadCanvas = (
  canvas: HTMLCanvasElement,
  page: number,
  total: number
) => Promise<SourcePage>

async function readPhoto(
  bytes: Uint8Array<ArrayBuffer>,
  kind: 'png' | 'jpeg' | 'webp',
  options: ScanOptions,
  scanCanvas: ReadCanvas
) {
  imageSize(bytes, kind)
  const { signal, rotation = 0 } = options
  const decoded = createImageBitmap(new Blob([bytes], { type: 'image/' + kind }), {
    imageOrientation: 'from-image',
  })
  void decoded
    .then(result => {
      if (signal.aborted) result.close()
    })
    .catch(() => {})
  const bitmap = await untilAborted(decoded, signal)
  try {
    const scale = boundedScale(bitmap.width, bitmap.height)
    const swap = rotation % 180 !== 0
    const w = bitmap.width * scale
    const h = bitmap.height * scale
    const { canvas, ctx } = newCanvas(swap ? h : w, swap ? w : h)
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.drawImage(bitmap, -w / 2, -h / 2, w, h)
    return await scanCanvas(canvas, 1, 1)
  } finally {
    bitmap.close()
  }
}

function readableScan(lines: SourceLine[]) {
  const average =
    lines.reduce((sum, line) => sum + (line.confidence ?? 80), 0) / Math.max(1, lines.length)
  return average >= 50 && isReadable(lines.map(l => l.text).join(' '))
}

export async function extractNotice(file: File, options: ScanOptions): Promise<ScanDocument> {
  const { signal, progress } = options
  signal.throwIfAborted()
  if (file.size > MAX_FILE_BYTES) throw new ScanError('large')
  progress({ stage: 'opening' })
  const bytes = new Uint8Array(await untilAborted(file.arrayBuffer(), signal))
  const kind = sniffNotice(bytes, file.name)
  if (kind === 'text') {
    const text = new TextDecoder().decode(bytes).replace(/\r\n?/g, '\n').trim()
    if (!text) throw new ScanError('unreadable')
    return {
      name: file.name,
      kind,
      pages: [{ number: 1, mode: 'digital', lines: text.split('\n').map(text => ({ text })) }],
    }
  }
  const created: string[] = []
  let ocr: ReturnType<typeof createOcrSession> | undefined
  const scanCanvas: ReadCanvas = async (canvas, number, total) => {
    try {
      ocr ??= createOcrSession(options)
      const lines = await ocr.read(canvas, number, total)
      const blob = await untilAborted(canvasBlob(canvas, 'image/jpeg'), signal)
      const preview = URL.createObjectURL(blob)
      created.push(preview)
      return { number, mode: readableScan(lines) ? 'ocr' : 'unreadable', lines, preview }
    } finally {
      canvas.width = 0
      canvas.height = 0
    }
  }
  try {
    const pages =
      kind === 'pdf'
        ? await (await untilAborted(import('./pdf'), signal)).readPdf(bytes, options, scanCanvas)
        : [await readPhoto(bytes, kind, options, scanCanvas)]
    signal.throwIfAborted()
    progress({ stage: 'review' })
    return { name: file.name, kind, pages }
  } catch (error) {
    created.forEach(url => URL.revokeObjectURL(url))
    if (signal.aborted || error instanceof ScanError) throw error
    throw new ScanError('corrupt')
  } finally {
    ocr?.terminate()
  }
}
