export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_PAGES = 10
export const MAX_PIXELS = 32_000_000
export const MAX_NOTICE_CHARS = 25_000

export type ScanLanguage = 'en' | 'hi' | 'bn'
export type FileKind = 'pdf' | 'jpeg' | 'png' | 'webp' | 'text'
export type ScanErrorCode =
  | 'empty'
  | 'large'
  | 'unsupported'
  | 'pixels'
  | 'corrupt'
  | 'password'
  | 'pages'
  | 'unreadable'
  | 'engine'
export class ScanError extends Error {
  constructor(readonly code: ScanErrorCode) {
    super(code)
  }
}
export type SourceBox = { x: number; y: number; w: number; h: number }
export type SourceLine = { text: string; box?: SourceBox; confidence?: number }
export type SourcePage = {
  number: number
  mode: 'digital' | 'ocr' | 'unreadable'
  lines: SourceLine[]
  preview?: string
}
export type ScanDocument = { name: string; kind: FileKind; pages: SourcePage[] }
export const pageText = (page: SourcePage): string => page.lines.map(line => line.text).join('\n')

export const isReadable = (value: string) => {
  const words = value.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  return words.length >= 4 && words.join('').length >= 16
}
export const hasUsefulDigitalText = (lines: SourceLine[]) =>
  lines.filter(line => isReadable(line.text)).length >= 2 ||
  (lines.length >= 3 &&
    isReadable(lines.map(line => line.text).join(' ')) &&
    lines.reduce((n, line) => n + line.text.length, 0) >= 110)

export function sniffNotice(bytes: Uint8Array, name: string): FileKind {
  if (bytes.length === 0) throw new ScanError('empty')
  if (bytes.length > MAX_FILE_BYTES) throw new ScanError('large')
  const has = (start: number, values: number[]) => values.every((b, i) => bytes[start + i] === b)
  const ascii = (start: number, value: string) =>
    has(
      start,
      Array.from(value, c => c.charCodeAt(0))
    )
  if (ascii(0, '%PDF-')) return 'pdf'
  if (has(0, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (has(0, [137, 80, 78, 71, 13, 10, 26, 10])) return 'png'
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'webp'
  if (/\.txt$/i.test(name)) {
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      if (
        /[^\P{Cc}\n\r\t]/u.test(content) ||
        /<\s*(?:!doctype|html|script|svg|iframe|\?xml)\b/i.test(content)
      ) {
        throw new ScanError('unsupported')
      }
      return 'text'
    } catch {
      throw new ScanError('unsupported')
    }
  }
  throw new ScanError('unsupported')
}

const readDimensions = (width: number, height: number) => {
  if (!width || !height) throw new ScanError('corrupt')
  if (width * height > MAX_PIXELS || Math.max(width, height) > 12000) throw new ScanError('pixels')
  return { width, height }
}

function webpSize(view: DataView) {
  if (view.byteLength < 30) throw new ScanError('corrupt')
  const chunk = view.getUint32(12)
  if (chunk === 0x56503858) {
    const uint24 = (x: number) => view.getUint16(x, true) + view.getUint8(x + 2) * 65536
    return readDimensions(1 + uint24(24), 1 + uint24(27))
  }
  if (chunk === 0x5650384c && view.getUint8(20) === 0x2f) {
    const bits = view.getUint32(21, true)
    return readDimensions(1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff))
  }
  if (chunk === 0x56503820 && view.getUint32(23) >>> 8 === 0x9d012a) {
    return readDimensions(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff)
  }
  throw new ScanError('corrupt')
}

const isFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
const isStandalone = (marker: number) => marker === 1 || (marker >= 0xd0 && marker <= 0xd7)

const atImageData = (marker: number) => marker === 0xda || marker === 0xd9

function jpegSize(view: DataView) {
  for (let i = 2; i + 3 < view.byteLength;) {
    if (view.getUint8(i++) !== 0xff) break
    while (i < view.byteLength && view.getUint8(i) === 0xff) i++
    if (i + 2 >= view.byteLength) break
    const marker = view.getUint8(i++)
    if (atImageData(marker)) break
    if (isStandalone(marker)) continue
    const length = view.getUint16(i)
    if (length < 2 || i + length > view.byteLength) break
    if (isFrame(marker) && length >= 8) {
      return readDimensions(view.getUint16(i + 5), view.getUint16(i + 3))
    }
    i += length
  }
  throw new ScanError('corrupt')
}

export function imageSize(bytes: Uint8Array, kind: 'png' | 'jpeg' | 'webp') {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (kind === 'webp') return webpSize(view)
  if (kind === 'jpeg') return jpegSize(view)
  if (bytes.length < 33 || view.getUint32(12) !== 0x49484452) throw new ScanError('corrupt')
  return readDimensions(view.getUint32(16), view.getUint32(20))
}
