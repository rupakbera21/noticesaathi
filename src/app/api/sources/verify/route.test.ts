/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { POST } from './route'
import { POST as analyze } from '@/app/api/analyze/route'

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

import { createSourceCheckToken } from '@/features/official-sources/analysisToken'
import { verifyOfficialSources } from '@/features/official-sources/serverVerify'
import { admit } from '@/services/admission'

const mockAdmit = admit as jest.MockedFunction<typeof admit>

describe('POST /api/sources/verify', () => {
  const originalEnv = { ...process.env }
  afterEach(() => {
    process.env = { ...originalEnv }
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

  it('reserves analysis capacity only for valid analysis-bound citations', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'synthetic'
    const token = createSourceCheckToken('completed', ['Section 62'])!
    const request = async (analysisId: string, citation: string, sourceCheckToken?: string) => {
      const response = await POST(
        new NextRequest('http://localhost:3000/api/sources/verify', {
          method: 'POST',
          headers: sourceCheckToken ? { 'X-Source-Check-Token': sourceCheckToken } : {},
          body: JSON.stringify({
            analysisId,
            citations: [{ identifier: citation }],
            sourceCheckToken,
          }),
        })
      )
      expect(response.status).toBe(200)
    }
    await request('completed', 'Section 62', token)
    expect(mockAdmit.mock.lastCall?.[1]).toBe('sources-verify-analysis')
    expect(jest.mocked(verifyOfficialSources).mock.lastCall?.[0].verifiedAnalysisId).toBe(
      'completed'
    )
    const mismatch = await POST(
      new NextRequest('http://localhost:3000/api/sources/verify', {
        method: 'POST',
        headers: { 'X-Source-Check-Token': token },
        body: JSON.stringify({
          analysisId: 'forged',
          citations: [{ identifier: 'Section 62' }],
          sourceCheckToken: token,
        }),
      })
    )
    expect(mismatch.status).toBe(400)
    const wrongCitation = await POST(
      new NextRequest('http://localhost:3000/api/sources/verify', {
        method: 'POST',
        headers: { 'X-Source-Check-Token': token },
        body: JSON.stringify({
          analysisId: 'completed',
          citations: [{ identifier: 'Rule 68' }],
          sourceCheckToken: token,
        }),
      })
    )
    expect(wrongCitation.status).toBe(400)
    await request('completed', 'Section 62')
    expect(mockAdmit.mock.lastCall?.[1]).toBe('sources-verify')
    expect(jest.mocked(verifyOfficialSources).mock.lastCall?.[0].verifiedAnalysisId).toBeUndefined()
  })

  it('carries a capability from completed analysis through verification', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'synthetic'
    const analysis = await analyze(
      new NextRequest('http://localhost:3000/api/analyze', {
        method: 'POST',
        body: JSON.stringify({
          noticeText:
            'FORM GST GSTR-3A. Notice under Section 46 and Section 62. Return required within 15 days.',
          processing: 'rules',
        }),
      })
    )
    expect(analysis.status).toBe(200)
    const data = await analysis.json()
    const citations = [
      ...data.notice.sectionsCited,
      ...data.notice.rulesCited,
      ...data.notice.formsCited,
    ]
      .filter(Boolean)
      .slice(0, 8)
      .map(identifier => ({ identifier }))
    expect(citations.length).toBeGreaterThan(0)
    const response = await POST(
      new NextRequest('http://localhost:3000/api/sources/verify', {
        method: 'POST',
        headers: { 'X-Source-Check-Token': data.sourceCheckToken },
        body: JSON.stringify({
          analysisId: data.analysisId,
          sourceCheckToken: data.sourceCheckToken,
          citations,
        }),
      })
    )
    expect(response.status).toBe(200)
    expect(jest.mocked(verifyOfficialSources).mock.lastCall?.[0].verifiedAnalysisId).toBe(
      data.analysisId
    )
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
