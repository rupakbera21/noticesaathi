import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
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

  afterEach(() => {
    global.fetch = originalFetch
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

  it('automatically triggers /api/sources/verify once per analysisId and ignores language changes', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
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
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const { rerender } = render(
      <OfficialSourceCheck
        noticeKey="gstr3a"
        analysisId="analysis-test-1"
        citationIdentifiers={['Section 62', 'Rule 68']}
        language="en"
      />
    )

    await waitFor(() => {
      expect(
        screen.getAllByTestId('source-status-supporting_passage_found').length
      ).toBeGreaterThanOrEqual(1)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Switching UI language or toggling details must NOT re-trigger paid source verification
    rerender(
      <OfficialSourceCheck
        noticeKey="gstr3a"
        analysisId="analysis-test-1"
        citationIdentifiers={['Section 62', 'Rule 68']}
        language="hi"
      />
    )
    fireEvent.click(screen.getByTestId('official-source-check').querySelector('summary')!)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
