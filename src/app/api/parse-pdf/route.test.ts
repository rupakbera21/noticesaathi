/** @jest-environment node */
import fs from 'node:fs'
import { NextRequest } from 'next/server'
import { POST } from './route'
import { extractWithRules } from '@/services/extract/ruleBasedExtract'
const request = (file?: File | string) => {
  const data = new FormData()
  if (file) data.append('file', file)
  return new NextRequest('http://localhost/api/parse-pdf', { method: 'POST', body: data })
}
describe('PDF intake with actual parser worker', () => {
  it.each([undefined, 'not a file'])('rejects missing or invalid file field', async file => {
    expect((await POST(request(file))).status).toBe(400)
  })
  it('rejects oversized files', async () => {
    expect(
      (await POST(request(new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'large.pdf')))).status
    ).toBe(413)
  })
  it('accepts UTF-8 text', async () => {
    const text = 'synthetic notice for testing'
    const res = await POST(request(new File([text], 'sample.txt', { type: 'text/plain' })))
    expect((await res.json()).text).toBe(text)
  })
  it.each([
    ['digital', 200],
    ['mixed', 422],
  ] as const)('checks real %s PDF pages', async (name, status) => {
    const file = new File(
      [new Uint8Array(fs.readFileSync('__tests__/fixtures/' + name + '.pdf'))],
      'notice.pdf',
      { type: 'application/pdf' }
    )
    const res = await POST(request(file))
    expect(res.status).toBe(status)
    if (status === 200) expect((await res.json()).text).toContain('Synthetic cover')
  })
  it.each([
    ['mismatch', 415],
    ['%PDF-1.4 invalid', 422],
  ] as const)('rejects invalid PDF contents', async (text, status) => {
    expect(
      (await POST(request(new File([text], 'bad.pdf', { type: 'application/pdf' })))).status
    ).toBe(status)
  })
  it('preserves a synthetic GSTIN split across adjacent PDF text items', async () => {
    const bytes = fs.readFileSync('__tests__/fixtures/split-gstin.pdf')
    const res = await POST(
      request(new File([new Uint8Array(bytes)], 'notice.pdf', { type: 'application/pdf' }))
    )
    expect(res.status).toBe(200)
    const { text } = await res.json()
    expect(text).toContain('00AAAAA0000A1Z0 Tax: 12.5')
    expect(text).toContain('\nReference: SYNTHETIC')
    expect(extractWithRules(text).detectedGstin).toBe('00AAAAA0000A1Z0')
  })
})
