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
// A large image can contain the actual notice even when a header/footer is selectable.
const SCAN_IMAGE_AREA_RATIO = 0.25

type PdfOperators = typeof import('pdfjs-dist').OPS

function areaScale(matrix?: number[]) {
  return matrix ? Math.abs(matrix[0]! * matrix[3]! - matrix[1]! * matrix[2]!) : 1
}

function paintedRasterArea(op: number, args: unknown[], ops: PdfOperators) {
  if (
    op === ops.paintImageXObject ||
    op === ops.paintInlineImageXObject ||
    op === ops.paintImageMaskXObject
  ) {
    return 1
  }
  if (op === ops.paintImageXObjectRepeat) {
    const [, x, y, positions] = args as [string, number, number, ArrayLike<number>]
    return Math.abs(x * y) * (positions.length / 2)
  }
  if (op === ops.paintInlineImageXObjectGroup) {
    const [, items] = args as [unknown, { transform: number[] }[]]
    return items.reduce((area, item) => area + areaScale(item.transform), 0)
  }
  return 0
}

async function hasLargeRaster(page: PDFPageProxy, ops: PdfOperators, signal: AbortSignal) {
  const [left, bottom, right, top] = page.view as [number, number, number, number]
  const threshold = (right - left) * (top - bottom) * SCAN_IMAGE_AREA_RATIO
  const { fnArray, argsArray } = await untilAborted(page.getOperatorList(), signal)
  const scales: number[] = []
  let scale = 1
  let rasterArea = 0
  for (const [i, op] of fnArray.entries()) {
    const args = argsArray[i]
    if (op === ops.save || op === ops.paintFormXObjectBegin) {
      scales.push(scale)
      if (op === ops.paintFormXObjectBegin) scale *= areaScale(args?.[0])
    } else if (op === ops.restore || op === ops.paintFormXObjectEnd) {
      scale = scales.pop() ?? 1
    } else if (op === ops.transform) {
      scale *= areaScale(args)
    } else {
      rasterArea += scale * paintedRasterArea(op, args ?? [], ops)
    }
    if (rasterArea >= threshold) return true
  }
  return false
}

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

async function readPages(
  pdf: PDFDocumentProxy,
  options: ScanOptions,
  scanCanvas: ReadCanvas,
  ops: PdfOperators
) {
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
      if (hasUsefulDigitalText(lines) && !(await hasLargeRaster(page, ops, signal))) {
        results.push({ number: i, mode: 'digital', lines })
      } else {
        results.push(await scanCanvas(await renderPdf(page, signal, 2.7), i, pdf.numPages))
      }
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
    return await readPages(pdf, options, scanCanvas, pdfjs.OPS)
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new ScanError('password')
    throw error
  } finally {
    await task.destroy().catch(() => {})
  }
}
