import React, { StrictMode } from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { AnalysisStatusAlerts } from '@/components/AnalysisStatusAlerts'
import { OfficialSourceCheck } from '@/features/official-sources/OfficialSourceCheck'
import type { AnalysisResponse } from '@/components/NoticeModalsAndResults'
import { checkTotalsConsistency } from '@/domain/totals'
import { evaluateEscalation } from '@/domain/escalation'

const baseAnalysis: AnalysisResponse = {
  analysisId: 'analysis-test-1',
  notice: {
    noticeType: 'GSTR_3A_NON_FILER',
    noticeTypeDescription: 'Notice to Return Defaulter (GSTR-3A)',
    issuingAuthority: 'CGST',
    taxpayerGstin: '27AABCU9603R1ZN',
    taxpayerTradeName: 'Sample Traders',
    noticeReferenceNumber: 'GSTR3A/01',
    noticeDate: '2026-11-01',
    taxPeriod: '2025-26',
    sectionsCited: ['Section 46', 'Section 62'],
    rulesCited: ['Rule 68'],
    formsCited: ['GSTR-3A'],
    taxDemand: 0,
    interestDemand: 0,
    penaltyDemand: 0,
    otherDemand: 0,
    totalStatedDemand: 0,
    replyDeadlineDate: '2026-11-16',
    replyDaysAllowed: 15,
    documentsRequested: [],
    statedGrounds: [],
    allegationsOfFraudOrWilfulSuppression: false,
    extractionConfidence: 0.95,
  },
  totals: checkTotalsConsistency({
    taxDemand: 0,
    interestDemand: 0,
    penaltyDemand: 0,
    otherDemand: 0,
    statedTotal: 0,
  }),
  escalation: evaluateEscalation({
    noticeType: 'GSTR_3A_NON_FILER',
    noticeTypeDescription: 'Notice to Return Defaulter (GSTR-3A)',
    issuingAuthority: 'CGST',
    taxpayerGstin: '27AABCU9603R1ZN',
    taxpayerTradeName: 'Sample Traders',
    noticeReferenceNumber: 'GSTR3A/01',
    noticeDate: '2026-11-01',
    taxPeriod: '2025-26',
    sectionsCited: ['Section 46', 'Section 62'],
    rulesCited: ['Rule 68'],
    formsCited: ['GSTR-3A'],
    taxDemand: 0,
    interestDemand: 0,
    penaltyDemand: 0,
    otherDemand: 0,
    totalStatedDemand: 0,
    replyDeadlineDate: '2026-11-16',
    replyDaysAllowed: 15,
    documentsRequested: [],
    statedGrounds: [],
    allegationsOfFraudOrWilfulSuppression: false,
    extractionConfidence: 0.95,
  }),
  citations: [],
  orchestration: {
    providerUsed: 'GROQ',
    modelName: 'llama-3',
    latencyMs: 320,
    discrepancyFlags: [],
    grounding: { unverifiedCitations: [] },
  },
  explanation: 'Sample explanation',
  deadline: {
    status: 'explicit',
    formattedDate: '16 Nov 2026',
    remainingDays: 10,
    isExpired: false,
  },
}

describe('AnalysisStatusAlerts and OfficialSourceCheck', () => {
  const originalFetch = global.fetch
  const originalTimeout = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout')

  afterEach(() => {
    global.fetch = originalFetch
    if (originalTimeout) Object.defineProperty(AbortSignal, 'timeout', originalTimeout)
    else Reflect.deleteProperty(AbortSignal, 'timeout')
    jest.restoreAllMocks()
  })

  it('keeps raw provider details collapsed and omits transcript warning on non-document input', () => {
    render(
      <AnalysisStatusAlerts analysis={baseAnalysis} language="en" isDocumentExtraction={false} />
    )
    expect(screen.queryByTestId('material-issues-banner')).not.toBeInTheDocument()
    const details = screen.getByTestId('analysis-details')
    expect(details).not.toHaveAttribute('open')
    expect(details).toHaveTextContent('Analysis details')
  })

  it('shows localized transcript guidance when extracted from an uploaded document', () => {
    const { rerender } = render(
      <AnalysisStatusAlerts analysis={baseAnalysis} language="hi" isDocumentExtraction />
    )
    expect(screen.getByTestId('material-issues-banner')).toHaveTextContent('अपलोड किए गए दस्तावेज़')
    rerender(<AnalysisStatusAlerts analysis={baseAnalysis} language="bn" isDocumentExtraction />)
    expect(screen.getByTestId('material-issues-banner')).toHaveTextContent('আপলোড করা নথি')
  })

  it.each([
    ['en', 'Unverified reference'],
    ['hi', 'असत्यापित संदर्भ'],
    ['bn', 'যাচাই করা হয়নি এমন রেফারেন্স'],
  ] as const)('shows every unverified citation in %s without discrepancies', (language, label) => {
    render(
      <AnalysisStatusAlerts
        analysis={{
          ...baseAnalysis,
          orchestration: {
            providerUsed: 'GROQ',
            discrepancyFlags: [],
            grounding: { unverifiedCitations: ['Section 999', 'Rule 999'] },
          },
        }}
        language={language}
      />
    )
    const banner = within(screen.getByTestId('material-issues-banner'))
    expect(banner.getByText(`${label}: Section 999`)).toBeInTheDocument()
    expect(banner.getByText(`${label}: Rule 999`)).toBeInTheDocument()
  })

  it('automatically triggers /api/sources/verify once per analysisId and ignores language changes', async () => {
    let resolveVerification!: (response: unknown) => void
    const verify = jest.fn(
      (_options?: RequestInit) =>
        new Promise(resolve => {
          resolveVerification = resolve
        })
    )
    // jsdom 20 does not implement AbortSignal.timeout.
    if (!AbortSignal.timeout) {
      Object.defineProperty(AbortSignal, 'timeout', {
        configurable: true,
        value: () => new AbortController().signal,
      })
    }
    const loadSnapshot = jest.fn().mockResolvedValue({ ok: false })
    global.fetch = jest.fn((url, options) => {
      if (url === '/api/sources/verify') return verify(options)
      if (url === '/gstr3a-sources.json') return loadSnapshot()
      throw new Error(`Unexpected fetch: ${url}`)
    })
    const result = {
      ok: true,
      json: async () => ({
        analysisId: 'analysis-test-1',
        overallStatus: 'supporting_passage_found',
        checkedAt: '2026-12-05T00:00:00Z',
        references: [
          {
            identifier: 'Section 62',
            citedInNotice: true,
            matchType: 'exact',
            status: 'supporting_passage_found',
            officialTitle: 'CGST Act — Section 62',
            officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
            authority: 'CBIC',
            excerpt: '62. Assessment of non-filers of returns.',
            fetchedAt: '2026-12-05T00:00:00Z',
            cached: false,
            sourceType: 'live_olostep',
            scope: 'Matched official provision text.',
          },
        ],
        claims: [],
        privateFactsNote: 'Checks statutory identifiers only.',
      }),
    }

    const { rerender } = render(
      <OfficialSourceCheck
        noticeKey="gstr3a"
        analysisId="analysis-test-1"
        citationIdentifiers={['Section 62', 'Rule 68']}
        language="en"
      />
    )

    expect(verify).toHaveBeenCalledTimes(1)
    const signal = verify.mock.calls[0]?.[0]?.signal

    rerender(
      <OfficialSourceCheck
        noticeKey="gstr3a"
        analysisId="analysis-test-1"
        citationIdentifiers={['Section 62', 'Rule 68']}
        language="hi"
      />
    )
    expect(signal?.aborted).toBe(false)
    resolveVerification(result)
    expect(
      (await screen.findAllByTestId('source-status-supporting_passage_found')).length
    ).toBeGreaterThanOrEqual(1)
    fireEvent.click(screen.getByTestId('official-source-check').querySelector('summary')!)
    await waitFor(() => expect(loadSnapshot).toHaveBeenCalledTimes(1))
    expect(verify).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['en', 'Some source checks unavailable'],
    ['hi', 'कुछ स्रोतों की जांच अनुपलब्ध है'],
    ['bn', 'কিছু উৎস যাচাই করা যায়নি'],
  ] as const)(
    'shows partial availability in the collapsed summary in %s',
    async (language, label) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          analysisId: 'mixed',
          overallStatus: 'partially_unavailable',
          references: [],
          claims: [],
        }),
      })
      render(
        <OfficialSourceCheck
          analysisId="mixed"
          citationIdentifiers={['Section 62']}
          language={language}
        />
      )
      const panel = screen.getByTestId('official-source-check')
      expect(panel).not.toHaveAttribute('open')
      expect(await screen.findByTestId('source-status-partially_unavailable')).toHaveTextContent(
        label
      )
    }
  )

  it('replaces work aborted by effect replay or an analysis change', async () => {
    const signals: AbortSignal[] = []
    global.fetch = jest.fn(async (_url, options) => {
      signals.push(options?.signal as AbortSignal)
      return new Promise<Response>(() => {})
    })

    const panel = (analysisId: string) => (
      <StrictMode>
        <OfficialSourceCheck analysisId={analysisId} citationIdentifiers={['Section 62']} />
      </StrictMode>
    )
    const { rerender } = render(panel('first'))
    expect(signals.map(signal => signal.aborted)).toEqual([true, false])
    rerender(panel('second'))
    expect(signals.map(signal => signal.aborted)).toEqual([true, true, false])
  })
})
