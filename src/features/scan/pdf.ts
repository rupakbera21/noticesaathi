import type { PDFPageProxy, PDFDocumentProxy } from 'pdfjs-dist'
import type { ReadCanvas, ScanOptions } from './extract'
import {
  MAX_PAGES,
  hasUsefulDigitalText,
  ScanError,
  type SourceLine,
  type SourcePage,
} from './model'
import { untilAborted, boundedScale, newCanvas } from './canvas'

const ASSETS = '/ocr-v1/assets'
const MAX_EMBEDDED_PIXELS = 32_000_000

async function renderPdf(page: PDFPageProxy, signal: AbortSignal, scale: number) {
  const base = page.getViewport({ scale: 1 })
  if (!Number.isFinite(base.width * base.height) || base.width <= 0 || base.height <= 0) {
    throw new ScanError('corrupt')
  }
  const viewport = page.getViewport({ scale: boundedScale(base.width, base.height, scale) })
  const { canvas } = newCanvas(viewport.width, viewport.height)
  try {
    const render = page.render({ canvas, viewport })
    await untilAborted(render.promise, signal, () => render.cancel())
    return canvas
  } catch (error) {
    canvas.width = 0
    canvas.height = 0
    throw error
  }
}

async function digitalLines(page: PDFPageProxy, signal: AbortSignal) {
  const contents = await untilAborted(page.getTextContent(), signal)
  const lines: SourceLine[] = []
  let text = ''
  let previousY: number | undefined
  let endX = 0
  const push = () => {
    if (text.trim()) lines.push({ text: text.trim() })
    text = ''
    endX = 0
  }
  for (const item of contents.items) {
    if (!('str' in item)) continue
    const [, , , , x, y] = item.transform
    if (previousY !== undefined && Math.abs(y - previousY) > Math.max(1.6, item.height * 0.55))
      push()
    if (text && item.str && x - endX > 1 && !/\s$/.test(text)) text += ' '
    text += item.str
    previousY = y
    endX = x + item.width
    if (item.hasEOL) push()
  }
  push()
  return lines
}

async function readPages(pdf: PDFDocumentProxy, options: ScanOptions, scanCanvas: ReadCanvas) {
  const { signal, progress, forcePage, existing } = options
  const results: SourcePage[] = []
  if (pdf.numPages > MAX_PAGES) throw new ScanError('pages')
  for (let i = 1; i <= pdf.numPages; i++) {
    const prior =
      forcePage !== undefined && forcePage !== i && existing?.pages.find(p => p.number === i)
    if (prior) {
      results.push(prior)
      continue
    }
    progress({ stage: 'reading', page: i, total: pdf.numPages })
    const page = await untilAborted(pdf.getPage(i), signal)
    try {
      const lines = forcePage === i ? [] : await digitalLines(page, signal)
      if (hasUsefulDigitalText(lines)) results.push({ number: i, mode: 'digital', lines })
      else results.push(await scanCanvas(await renderPdf(page, signal, 2.7), i, pdf.numPages))
    } finally {
      page.cleanup()
    }
  }
  return results
}

export async function readPdf(
  bytes: Uint8Array<ArrayBuffer>,
  options: ScanOptions,
  scanCanvas: ReadCanvas
) {
  const { signal } = options
  const pdfjs = await untilAborted(import('pdfjs-dist'), signal)
  pdfjs.GlobalWorkerOptions.workerSrc = ASSETS + '/pdf.worker.min.mjs'
  const absolute = (path: string) => new URL(ASSETS + '/pdf/' + path, window.location.origin).href
  const task = pdfjs.getDocument({
    data: bytes,
    cMapUrl: absolute('cmaps/'),
    standardFontDataUrl: absolute('standard_fonts/'),
    wasmUrl: absolute('wasm/'),
    iccUrl: absolute('iccs/'),
    maxImageSize: MAX_EMBEDDED_PIXELS,
    canvasMaxAreaInBytes: 48_000_000,
    stopAtErrors: true,
    enableXfa: false,
  })
  try {
    const pdf = await untilAborted(task.promise, signal)
    return await readPages(pdf, options, scanCanvas)
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new ScanError('password')
    throw error
  } finally {
    await task.destroy().catch(() => {})
  }
}
