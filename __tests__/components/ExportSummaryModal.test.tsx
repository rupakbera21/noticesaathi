import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ExportSummaryModal } from '@/components/ExportSummaryModal'
import type { ExportAnalysisInput } from '@/domain/exportSummary'

const sampleAnalysis: ExportAnalysisInput = {
  notice: {
    noticeType: 'ASMT_10_SCRUTINY',
    noticeTypeDescription: 'Scrutiny of Returns (ASMT-10)',
    issuingAuthority: 'Assistant Commissioner, Central GST',
    taxpayerGstin: '07TESTU9999R1Z9',
    taxpayerTradeName: 'M/s Apex Synthetic Supplies',
    noticeReferenceNumber: 'ASMT10/DL/2024/0912',
    noticeDate: '2024-08-10',
    serviceDate: null,
    taxPeriod: 'FY 2023-24',
    sectionsCited: ['Section 61', 'Section 50'],
    rulesCited: ['Rule 99'],
    formsCited: ['ASMT-10'],
    taxDemand: 42000,
    interestDemand: 3500,
    penaltyDemand: 0,
    otherDemand: 0,
    totalStatedDemand: 45500,
    replyDeadlineDate: null,
    replyDaysAllowed: 30,
    isReceiptBased: true,
    deadlinePhrase: 'within 30 days of receipt',
    documentsRequested: ['GSTR-2B reconciliation sheet'],
    suggestedDocuments: ['Supplier tax invoices'],
    statedGrounds: ['Input tax credit mismatch'],
    allegationsOfFraudOrWilfulSuppression: false,
    extractionConfidence: 0.94,
    amountSources: {
      interestDemand: { status: 'uncertain', phrase: 'Interest under Sec 50' },
    },
  },
  totals: {
    computedTotal: 45500,
    statedTotal: 45500,
    difference: 0,
    isConsistent: true,
    hasDiscrepancy: false,
    discrepancyMessage: null,
  },
  escalation: {
    shouldEscalate: false,
    riskLevel: 'LOW',
    reasons: [],
    recommendedActions: [],
  },
  citations: [
    {
      id: 'sec-61',
      identifier: 'Section 61',
      title: 'Scrutiny of returns',
      contentSnippet: 'The proper officer may scrutinize...',
      sourceUrl: 'https://cbic.gov.in',
      authority: 'CBIC',
    },
  ],
  explanation: 'Plain-language summary of ASMT-10.',
  deadline: {
    status: 'uncertain',
    formattedDate: null,
    remainingDays: null,
    isExpired: false,
    message: 'Check the deadline on your notice',
  },
}

function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

describe('ExportSummaryModal', () => {
  const createdBlobs: Blob[] = []
  const origCreateObjectURL = URL.createObjectURL
  const origRevokeObjectURL = URL.revokeObjectURL
  let anchorClickSpy: jest.SpyInstance

  beforeEach(() => {
    createdBlobs.length = 0
    URL.createObjectURL = jest.fn((blob: Blob) => {
      createdBlobs.push(blob)
      return 'blob:mock-url'
    })
    URL.revokeObjectURL = jest.fn()
    anchorClickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    URL.createObjectURL = origCreateObjectURL
    URL.revokeObjectURL = origRevokeObjectURL
    anchorClickSpy.mockRestore()
    jest.restoreAllMocks()
  })

  it('requires reviewing personal details before enabling downloads', () => {
    render(<ExportSummaryModal analysis={sampleAnalysis} isOpen={true} onClose={jest.fn()} />)

    expect(screen.getByTestId('export-summary-modal')).toBeInTheDocument()
    expect(screen.getByTestId('export-amounts-section')).toHaveTextContent('₹45,500')
    expect(screen.getByTestId('export-deadline-section')).toHaveTextContent('receipt')
    expect(screen.getByTestId('export-citations-section')).toHaveTextContent('Section 61')
    expect(screen.getByTestId('export-checklist-section')).toHaveTextContent(
      'GSTR-2B reconciliation sheet'
    )
    expect(screen.getByTestId('export-ca-questions-section')).toHaveTextContent('ASMT-11')

    expect(screen.getByTestId('download-md-btn')).toBeDisabled()
    expect(screen.getByTestId('download-txt-btn')).toBeDisabled()
    expect(screen.getByTestId('download-html-btn')).toBeDisabled()
    expect(screen.getByTestId('copy-summary-btn')).toBeDisabled()

    const confirmBox = screen.getByTestId('confirm-personal-details-checkbox')
    fireEvent.click(confirmBox)
    expect(screen.getByTestId('download-md-btn')).not.toBeDisabled()

    // Editing a personal detail resets confirmation until re-reviewed
    fireEvent.change(screen.getByTestId('review-trade-name-input'), {
      target: { value: 'M/s Updated Traders' },
    })
    expect(screen.getByTestId('download-md-btn')).toBeDisabled()
  })

  it('exports edited draft reply, custom checklist/CA items, and masked identifiers', async () => {
    render(<ExportSummaryModal analysis={sampleAnalysis} isOpen={true} onClose={jest.fn()} />)

    fireEvent.change(screen.getByTestId('add-checklist-input'), {
      target: { value: 'Bank statement copy' },
    })
    fireEvent.click(screen.getByTestId('add-checklist-item-btn'))

    fireEvent.change(screen.getByTestId('add-ca-question-input'), {
      target: { value: 'Can we claim Rule 36(4) tolerance?' },
    })
    fireEvent.click(screen.getByTestId('add-ca-question-btn'))

    fireEvent.change(screen.getByTestId('export-draft-reply-textarea'), {
      target: { value: 'Custom edited reply text for portal submission' },
    })

    fireEvent.click(screen.getByTestId('mask-personal-details-checkbox'))
    fireEvent.click(screen.getByTestId('confirm-personal-details-checkbox'))
    fireEvent.click(screen.getByTestId('download-md-btn'))
    fireEvent.click(screen.getByTestId('download-txt-btn'))
    fireEvent.click(screen.getByTestId('download-html-btn'))

    expect(createdBlobs).toHaveLength(3)
    const exportedText = await readBlobText(createdBlobs[0]!)
    const exportedPlain = await readBlobText(createdBlobs[1]!)
    const exportedHtml = await readBlobText(createdBlobs[2]!)
    expect(exportedText).toContain('07***********Z9')
    expect(exportedText).not.toContain('07TESTU9999R1Z9')
    expect(exportedText).toContain('[x] Bank statement copy')
    expect(exportedText).toContain('Can we claim Rule 36(4) tolerance?')
    expect(exportedText).toContain('Custom edited reply text for portal submission')
    expect(exportedPlain).toContain('NOTICESAATHI — GST NOTICE SUMMARY')
    expect(exportedHtml).toContain('<!doctype html>')
  })

  it('refreshes structured draft reply from /api/draft-reply using reviewed details', async () => {
    const origFetch = global.fetch
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: true,
          draft: { fullReplyText: 'Structured server reply for M/s Reviewed Firm' },
        }),
    }) as unknown as typeof fetch

    try {
      render(<ExportSummaryModal analysis={sampleAnalysis} isOpen={true} onClose={jest.fn()} />)

      fireEvent.change(screen.getByTestId('review-trade-name-input'), {
        target: { value: 'M/s Reviewed Firm' },
      })
      fireEvent.click(screen.getByTestId('export-generate-draft-btn'))

      await waitFor(() => {
        expect(screen.getByTestId('export-draft-reply-textarea')).toHaveValue(
          'Structured server reply for M/s Reviewed Firm'
        )
      })
    } finally {
      global.fetch = origFetch
    }
  })
})
