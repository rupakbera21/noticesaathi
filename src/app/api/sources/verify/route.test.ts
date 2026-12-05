/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { POST } from './route'

jest.mock('@/services/admission', () => {
  const actual = jest.requireActual('@/services/admission')
  return {
    ...actual,
    admit: jest.fn(async () => null),
  }
})

jest.mock('@/features/official-sources/serverVerify', () => ({
  verifyOfficialSources: jest.fn(async ({ analysisId }) => ({
    analysisId,
    overallStatus: 'reference_matched',
    checkedAt: '2026-12-05T00:00:00Z',
    references: [],
    claims: [],
    privateFactsNote: 'Public sources only.',
  })),
}))

import { admit } from '@/services/admission'

const mockAdmit = admit as jest.MockedFunction<typeof admit>

describe('POST /api/sources/verify', () => {
  afterEach(() => {
    mockAdmit.mockReset().mockResolvedValue(null)
  })

  it('enforces rate limiting via admit()', async () => {
    const { NextResponse } = await import('next/server')
    mockAdmit.mockResolvedValueOnce(
      NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
    )
    const req = new NextRequest('http://localhost:3000/api/sources/verify', {
      method: 'POST',
      body: JSON.stringify({
        analysisId: 'a1',
        citations: [{ identifier: 'Section 62' }],
      }),
    })
    const res = await POST(req)
    expect(res.status).toBe(429)
    expect(mockAdmit).toHaveBeenCalledWith(req, 'sources-verify', false)
  })

  it('rejects arbitrary URLs or private notice fields with 400', async () => {
    const cases = [
      { analysisId: 'a1', citations: [{ identifier: 'Section 62' }], url: 'https://evil.test' },
      { analysisId: 'a1', citations: [{ identifier: 'Section 62' }], noticeText: 'private text' },
      { analysisId: '', citations: [{ identifier: 'Section 62' }] },
    ]
    for (const payload of cases) {
      const req = new NextRequest('http://localhost:3000/api/sources/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
    }
  })

  it('returns verification result with private no-store cache headers', async () => {
    const req = new NextRequest('http://localhost:3000/api/sources/verify', {
      method: 'POST',
      body: JSON.stringify({
        analysisId: 'a-ok',
        noticeKey: 'gstr3a',
        citations: [{ identifier: 'Section 62' }, { identifier: 'Rule 68' }],
      }),
    })
    const res = await POST(req)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await res.json()).toMatchObject({
      analysisId: 'a-ok',
      overallStatus: 'reference_matched',
    })
  })
})
