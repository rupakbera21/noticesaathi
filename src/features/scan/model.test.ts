/** @jest-environment node */
import { hasUsefulDigitalText, imageSize, MAX_FILE_BYTES, sniffNotice, ScanError } from './model'

const ascii = (value: string) => new TextEncoder().encode(value)
const png = (width: number, height: number) => {
  const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...Array(25).fill(0)])
  const view = new DataView(bytes.buffer)
  view.setUint32(8, 13)
  view.setUint32(12, 0x49484452)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}
test('checks content signatures, rejects unsupported binary or markup renamed as text', () => {
  expect(sniffNotice(ascii('%PDF-1.7'), 'notice.exe')).toBe('pdf')
  expect(sniffNotice(ascii('FORM GST ASMT-10\nNotice language text'), 'synthetic.txt')).toBe('text')
  expect(sniffNotice(png(640, 480), 'wrong.pdf')).toBe('png')
  expect(sniffNotice(Uint8Array.of(0xff, 0xd8, 0xff), 'anything')).toBe('jpeg')
  expect(sniffNotice(ascii('RIFF1234WEBP'), 'anything')).toBe('webp')
  for (const [bytes, name] of [
    [ascii('<svg onload="nothing">'), 'a.txt'],
    [ascii('<!doctype html>'), 'a.txt'],
    [Uint8Array.of(0, 255), 'b.txt'],
  ] as const) {
    expect(() => sniffNotice(bytes, name)).toThrow(new ScanError('unsupported'))
  }
  expect(() => sniffNotice(Uint8Array.of(), 'empty.txt')).toThrow(new ScanError('empty'))
  expect(() => sniffNotice(new Uint8Array(MAX_FILE_BYTES + 1), 'too-large.pdf')).toThrow(
    new ScanError('large')
  )
})
test('bounds images before decoding and rejects incomplete headers', () => {
  expect(imageSize(png(1200, 950), 'png')).toEqual({ width: 1200, height: 950 })
  expect(() => imageSize(png(15000, 30000), 'png')).toThrow(new ScanError('pixels'))
  expect(() => imageSize(png(0, 0), 'png')).toThrow(new ScanError('corrupt'))
  expect(() => imageSize(png(640, 480).slice(0, 12), 'png')).toThrow(new ScanError('corrupt'))
})
test('a page watermark on its own does not pass for digital notice text', () => {
  expect(hasUsefulDigitalText([{ text: 'Watermark official synthetic notice page' }])).toBe(false)
  expect(
    hasUsefulDigitalText([
      { text: 'A longer first line in a synthetic notice' },
      { text: 'A longer second line of useful digital text' },
    ])
  ).toBe(true)
})
