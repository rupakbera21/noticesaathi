/**
 * @jest-environment node
 */
import { _resetSourceVerifyCacheForTesting, verifyOfficialSources } from './serverVerify'
import { isAllowedOfficialUrl, matchRegistryIdentifier } from './registry'
import { takeOfficialSourceBudget } from '@/services/rateLimit'

jest.mock('@/services/rateLimit', () => ({
  takeOfficialSourceBudget: jest.fn(),
}))

const takeBudget = jest.mocked(takeOfficialSourceBudget)

describe('Official source registry and serverVerify', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    _resetSourceVerifyCacheForTesting()
    takeBudget.mockReset().mockResolvedValue(true)
    process.env = { ...originalEnv, OLOSTEP_API_KEY: 'olostep-fixture' }
  })

  afterEach(() => {
    process.env = { ...originalEnv }
    jest.restoreAllMocks()
  })

  it('rejects non-official or non-HTTPS URLs in the allowlist', () => {
    expect(isAllowedOfficialUrl('https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf')).toBe(
      true
    )
    expect(isAllowedOfficialUrl('http://cbic-gst.gov.in/pdf/test.pdf')).toBe(false)
    expect(isAllowedOfficialUrl('https://evil.example.com/cbic-gst.gov.in')).toBe(false)
  })

  it('matches Section 62 and Rule 68 to official passages while flagging unknown and partial identifiers', async () => {
    const fetcher = jest.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { url_to_scrape: string }
      expect(init?.redirect).toBe('error')
      expect(isAllowedOfficialUrl(body.url_to_scrape)).toBe(true)
      // Verify no private data is sent
      expect(String(init?.body)).not.toContain('GSTIN')
      expect(String(init?.body)).not.toContain('27AABCU')

      if (body.url_to_scrape.includes('CGST-Act')) {
        return new Response(
          JSON.stringify({
            result: {
              markdown_content:
                '62. Assessment of non-filers of returns. — Where a registered person fails to furnish the return under section 39 even after notice under section 46, the assessment order shall be deemed to have been withdrawn if a valid return is furnished within thirty days.',
            },
          }),
          { status: 200 }
        )
      }
      return new Response(
        JSON.stringify({
          result: {
            markdown_content:
              '68. Notice to non-filers of returns. — A notice in FORM GSTR-3A shall be issued electronically.',
          },
        }),
        { status: 200 }
      )
    })

    const result = await verifyOfficialSources(
      {
        analysisId: 'analysis-1',
        citations: [
          { identifier: 'Section 62' },
          { identifier: 'Rule 68' },
          { identifier: 'Section 62(99)' },
          { identifier: 'Section 999' },
        ],
        claims: [
          {
            id: 'claim-supported',
            citationIdentifier: 'Section 62',
            statement:
              'Furnishing a valid return within 30 days allows the assessment order to be withdrawn.',
          },
          ...[
            'Assessment assessment is never allowed.',
            'Furnishing a valid return within 60 days allows the assessment order to be withdrawn.',
            'Furnishing a valid return within 999 days allows the officer to withdraw the assessment order.',
            'Furnishing a valid return within 30 days does not allow the assessment order to be withdrawn.',
            'Furnishing a valid return within 30 days after making payment allows the assessment order to be withdrawn.',
          ].map((statement, index) => ({
            id: `withdrawal-${index}`,
            citationIdentifier: 'Section 62',
            statement,
          })),
          {
            id: 'claim-unsupported',
            citationIdentifier: 'Section 62',
            statement: 'Penalty is automatically waived for all taxpayers forever.',
          },
        ],
      },
      fetcher as unknown as typeof fetch
    )

    const sec62 = result.references.find(r => r.identifier === 'Section 62')
    const rule68 = result.references.find(r => r.identifier === 'Rule 68')
    const partial = result.references.find(r => r.identifier === 'Section 62(99)')
    const unknown = result.references.find(r => r.identifier === 'Section 999')

    expect(sec62?.status).toBe('supporting_passage_found')
    expect(sec62?.matchType).toBe('exact')
    expect(sec62?.amendmentNote).toContain('Finance Act, 2023')
    expect(rule68?.status).toBe('supporting_passage_found')
    expect(partial?.matchType).toBe('partial')
    expect(partial?.status).toBe('needs_review')
    expect(unknown?.matchType).toBe('unmatched')
    expect(unknown?.status).toBe('needs_review')

    expect(result.claims.find(c => c.id === 'claim-supported')).toMatchObject({
      status: 'supporting_passage_found',
      sourceType: 'live_olostep',
    })
    expect(result.claims.slice(1).map(claim => claim.status)).toEqual(Array(6).fill('needs_review'))
  })

  it.each([
    [
      'the statutory condition',
      'furnishes',
      'of the service of the assessment order under sub-section (1)',
      'shall',
      ' but the liability for payment of interest under sub-section (1) of section 50 or for payment of late fee under section 47 shall continue.',
      'supporting_passage_found',
    ],
    [
      'a negated filing condition',
      'does not furnish',
      'of the service of the assessment order',
      'shall',
      '.',
      'needs_review',
    ],
    [
      'a negated withdrawal',
      'furnishes',
      'of the service of the assessment order',
      'shall not',
      '.',
      'needs_review',
    ],
    [
      'an additional filing condition',
      'furnishes',
      'of the service of the assessment order and pays the demand',
      'shall',
      '.',
      'needs_review',
    ],
    [
      'an additional withdrawal condition',
      'furnishes',
      'of the service of the assessment order',
      'shall',
      ' only after approval.',
      'needs_review',
    ],
  ])(
    'checks a Section 62 passage with %s',
    async (_label, filing, service, withdrawal, ending, status) => {
      const fetcher = jest.fn(async () =>
        Response.json({
          result: {
            markdown_content: `62. Assessment of non-filers of returns. (1) When a registered person fails to furnish a return after service of notice, the officer may assess the tax liability to the best of the officer’s judgment. The officer considers the material available or gathered and must issue the order within the period specified for the annual return for the financial year to which the unpaid tax relates. (2) Where the registered person ${filing} a valid return within thirty days ${service}, the said assessment order ${withdrawal} be deemed to have been withdrawn${ending} 63. Assessment of unregistered persons.`,
          },
        })
      )
      const result = await verifyOfficialSources(
        {
          analysisId: 'section-62-condition-first',
          citations: [{ identifier: 'Section 62' }],
          claims: [
            {
              id: 'withdrawal',
              citationIdentifier: 'Section 62',
              statement:
                'Furnishing a valid return within 30 days allows the assessment order to be withdrawn.',
            },
          ],
        },
        fetcher
      )
      expect(result.references[0]?.excerpt).toContain('of the service of the assessment order')
      expect(result.references[0]?.excerpt).not.toContain('Assessment of unregistered persons')
      expect(result.claims[0]?.status).toBe(status)
    }
  )

  it('lets a fresh analysis retry its own budget after another analysis is denied', async () => {
    let denyFirst!: (allowed: boolean) => void
    takeBudget.mockImplementation(id =>
      id === 'exhausted'
        ? new Promise(resolve => {
            denyFirst = resolve
          })
        : Promise.resolve(true)
    )
    const fetcher = jest.fn(async () =>
      Response.json({ result: { markdown_content: '62. Assessment of non-filers of returns.' } })
    )
    const citations = [{ identifier: 'Section 62' }]
    const exhausted = verifyOfficialSources(
      { analysisId: 'exhausted', verifiedAnalysisId: 'exhausted', citations },
      fetcher
    )
    const fresh = verifyOfficialSources(
      { analysisId: 'fresh', verifiedAnalysisId: 'fresh', citations },
      fetcher
    )
    denyFirst(false)
    const [a, b] = await Promise.all([exhausted, fresh])
    expect(a.references[0]?.status).toBe('unavailable')
    expect(b.references[0]?.status).toBe('supporting_passage_found')
    expect(takeBudget.mock.calls.map(call => call[0])).toEqual(['exhausted', 'fresh'])
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('does not let a denied public flight block an analysis flight for the same URL', async () => {
    let resolvePublic!: (allowed: boolean) => void
    takeBudget.mockImplementation(analysisId =>
      analysisId
        ? Promise.resolve(true)
        : new Promise(resolve => {
            resolvePublic = resolve
          })
    )
    const fetcher = jest.fn(async () =>
      Response.json({ result: { markdown_content: '62. Assessment of non-filers of returns.' } })
    )
    const request = { analysisId: 'a', citations: [{ identifier: 'Section 62' }] }
    const publicResult = verifyOfficialSources(request, fetcher)
    const analysisResult = verifyOfficialSources({ ...request, verifiedAnalysisId: 'a' }, fetcher)
    resolvePublic(false)
    const [publicCheck, analysisCheck] = await Promise.all([publicResult, analysisResult])
    expect(publicCheck.references[0]?.status).toBe('unavailable')
    expect(analysisCheck.references[0]?.status).toBe('supporting_passage_found')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('reports partial availability when any reference or claim could not be checked', async () => {
    const fetcher = jest.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const { url_to_scrape } = JSON.parse(String(init?.body)) as { url_to_scrape: string }
      return url_to_scrape.includes('CGST-Act')
        ? Response.json({
            result: { markdown_content: '62. Assessment of non-filers of returns.' },
          })
        : new Response('unavailable', { status: 503 })
    })
    const result = await verifyOfficialSources(
      {
        analysisId: 'mixed',
        citations: [{ identifier: 'Section 62' }, { identifier: 'Rule 68' }],
        claims: [{ id: 'missing', citationIdentifier: 'Section 46', statement: 'A claim.' }],
      },
      fetcher
    )
    expect(result.references.map(ref => ref.status)).toEqual([
      'supporting_passage_found',
      'unavailable',
    ])
    expect(result.claims[0]?.status).toBe('unavailable')
    expect(result.overallStatus).toBe('partially_unavailable')
  })

  it('recognizes an exact subdivision without treating the parent heading as evidence', async () => {
    const fetcher = jest.fn(async () =>
      Response.json({
        result: { markdown_content: '142. Notice and order for demand of amounts payable.' },
      })
    )
    const subdivision = { identifier: 'Rule 142(1A)' }
    const subdivisionOnly = await verifyOfficialSources(
      { analysisId: 'subdivision-only', citations: [subdivision] },
      fetcher
    )
    expect(fetcher).not.toHaveBeenCalled()
    expect(subdivisionOnly.references[0]).toMatchObject({
      matchType: 'exact',
      status: 'needs_review',
      excerpt: null,
    })

    const withParent = await verifyOfficialSources(
      { analysisId: 'with-parent', citations: [{ identifier: 'Rule 142' }, subdivision] },
      fetcher
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(withParent.references[0]?.status).toBe('supporting_passage_found')
    expect(withParent.references[1]?.status).toBe('needs_review')
  })

  it('identifies a saved summary without treating it as claim evidence', async () => {
    delete process.env['OLOSTEP_API_KEY']
    const result = await verifyOfficialSources({
      analysisId: 'summary-only',
      citations: [{ identifier: 'Section 62' }],
      claims: [
        {
          id: 'summary-overlap',
          citationIdentifier: 'Section 62',
          statement: 'Assessment assessment is never allowed.',
        },
      ],
    })
    expect(result.references[0]).toMatchObject({
      status: 'reference_matched',
      sourceType: 'local_kb',
    })
    expect(result.claims[0]).toMatchObject({ status: 'needs_review', sourceType: 'local_kb' })
  })

  it('keeps subsections distinct from base numbers and deduplicates spelling variants', async () => {
    delete process.env['OLOSTEP_API_KEY']
    const result = await verifyOfficialSources({
      analysisId: 'section-boundaries',
      citations: [
        { identifier: 'Section 6(2)' },
        { identifier: 'Sec. 6 ( 2 )' },
        { identifier: 'Section 62' },
      ],
    })
    expect(
      result.references.map(({ identifier, matchType, status }) => ({
        identifier,
        matchType,
        status,
      }))
    ).toEqual([
      { identifier: 'Section 6(2)', matchType: 'unmatched', status: 'needs_review' },
      { identifier: 'Section 62', matchType: 'exact', status: 'reference_matched' },
    ])
    expect(matchRegistryIdentifier('Sec. 73 (1)').matchType).toBe('exact')
    expect(matchRegistryIdentifier('Rule 142(1A)').matchType).toBe('exact')
    expect(matchRegistryIdentifier('Section 731').matchType).toBe('unmatched')
    expect(matchRegistryIdentifier('Section 6 2').matchType).toBe('unmatched')
    expect(matchRegistryIdentifier('Section 62 of the CGST Act').matchType).toBe('partial')
  })

  it('reuses cached public sources and deduplicates simultaneous requests', async () => {
    let resolveFetch!: (res: Response) => void
    const fetcher = jest.fn(
      () =>
        new Promise<Response>(resolve => {
          resolveFetch = resolve
        })
    )

    const p1 = verifyOfficialSources(
      { analysisId: 'a1', citations: [{ identifier: 'Section 62' }] },
      fetcher as unknown as typeof fetch
    )
    const p2 = verifyOfficialSources(
      { analysisId: 'a2', citations: [{ identifier: 'Section 62' }] },
      fetcher as unknown as typeof fetch
    )

    // Allow the shared budget check to finish before resolving the provider call.
    await Promise.resolve()
    expect(fetcher).toHaveBeenCalledTimes(1)

    resolveFetch(
      new Response(
        JSON.stringify({
          result: {
            markdown_content: '62. Assessment of non-filers of returns. — Valid return.',
          },
        }),
        { status: 200 }
      )
    )

    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1.references[0]?.status).toBe('supporting_passage_found')
    expect(r2.references[0]?.status).toBe('supporting_passage_found')

    // Subsequent call uses cache without calling fetcher again
    const r3 = await verifyOfficialSources(
      { analysisId: 'a3', citations: [{ identifier: 'Section 62' }] },
      fetcher as unknown as typeof fetch
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(takeBudget).toHaveBeenCalledTimes(1)
    expect(r3.references[0]?.cached).toBe(true)
    expect(r3.references[0]?.sourceType).toBe('cached_olostep')
  })

  it.each([402, 429, 503])(
    'reports unavailable without calling claim false when Olostep returns HTTP %s',
    async status => {
      const fetcher = jest.fn(async () => new Response('error', { status }))
      const result = await verifyOfficialSources(
        {
          analysisId: 'a-err',
          citations: [{ identifier: 'Section 62' }],
          claims: [
            {
              id: 'c1',
              citationIdentifier: 'Section 62',
              statement: 'Assessment under Section 62',
            },
          ],
        },
        fetcher as unknown as typeof fetch
      )
      expect(result.overallStatus).toBe('unavailable')
      expect(result.references[0]?.status).toBe('unavailable')
      expect(result.claims[0]?.status).toBe('unavailable')
    }
  )

  it('returns saved reference context without scraping when the shared budget denies a cache miss', async () => {
    takeBudget.mockResolvedValue(false)
    const fetcher = jest.fn()
    const result = await verifyOfficialSources(
      {
        analysisId: 'budget-denied',
        citations: [{ identifier: 'Section 62' }, { identifier: 'Rule 68' }],
      },
      fetcher
    )
    expect(takeBudget).toHaveBeenCalledTimes(2)
    expect(fetcher).not.toHaveBeenCalled()
    expect(result.overallStatus).toBe('unavailable')
    expect(result.references.map(reference => reference.status)).toEqual([
      'unavailable',
      'unavailable',
    ])
    expect(result.references[0]?.excerpt).toBeTruthy()
  })

  it('falls back to local KB reference_matched when OLOSTEP_API_KEY is missing', async () => {
    delete process.env['OLOSTEP_API_KEY']
    const fetcher = jest.fn()
    const result = await verifyOfficialSources(
      {
        analysisId: 'a-nokey',
        citations: [{ identifier: 'Section 62' }, { identifier: 'Rule 68' }],
      },
      fetcher as unknown as typeof fetch
    )
    expect(fetcher).not.toHaveBeenCalled()
    expect(takeBudget).not.toHaveBeenCalled()
    expect(result.overallStatus).toBe('reference_matched')
    expect(result.references[0]?.sourceType).toBe('local_kb')
    expect(result.references[1]?.sourceType).toBe('local_kb')
  })
})
