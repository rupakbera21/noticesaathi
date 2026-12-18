import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { NoticeAnalyzer } from '@/components/NoticeAnalyzer'

jest.mock('@/features/scan/extract', () => ({ extractNotice: jest.fn() }))
import { extractNotice } from '@/features/scan/extract'

// Mock fetch globally
const mockAnalysisData = {
  success: true,
  analysisId: 'synthetic-analysis',
  notice: {
    noticeType: 'ASMT_10_SCRUTINY',
    noticeTypeDescription: 'Scrutiny of Returns (ASMT-10)',
    issuingAuthority: 'Office of the Assistant Commissioner, Central GST',
    taxpayerGstin: '07TESTU9999R1Z9',
    taxpayerTradeName: 'Apex Synthetic Supplies',
    noticeReferenceNumber: 'ASMT10/DL/2024/0912',
    noticeDate: '2024-08-10',
    taxPeriod: 'FY 2023-24',
    sectionsCited: ['Section 61', 'Section 50'],
    rulesCited: ['Rule 99'],
    formsCited: ['ASMT-10'],
    taxDemand: 42000,
    interestDemand: 3500,
    penaltyDemand: 0,
    otherDemand: 0,
    totalStatedDemand: 45500,
    replyDeadlineDate: '2024-09-09',
    replyDaysAllowed: 30,
    documentsRequested: ['GSTR-2B reconciliation statement'],
    statedGrounds: ['Input tax credit mismatch'],
    allegationsOfFraudOrWilfulSuppression: false,
    extractionConfidence: 0.95,
  },
  totals: {
    isConsistent: true,
    hasDiscrepancy: false,
    itemizedTotal: 45500,
    statedTotal: 45500,
    discrepancyMessage: null,
  },
  escalation: {
    shouldEscalate: false,
    riskLevel: 'LOW',
    reasons: [],
    suggestedActions: [],
  },
  citations: [
    {
      id: 'sec-61',
      identifier: 'Section 61',
      title: 'Scrutiny of Returns',
      contentSnippet: 'The proper officer may scrutinize the return...',
      sourceUrl: 'https://cbic.gov.in',
      authority: 'CBIC',
    },
  ],
  explanation: 'This notice relates to return scrutiny for discrepancies in input tax credit.',
  deadline: {
    formattedDate: '09/09/2024',
    remainingDays: 20,
    isExpired: false,
  },
}

describe('NoticeAnalyzer Component', () => {
  beforeEach(() => {
    // jsdom lacks the scroll API used when the result animation finishes.
    HTMLElement.prototype.scrollIntoView = jest.fn()
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('/api/analyze')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(mockAnalysisData),
        })
      }
      if (url.includes('/api/parse-pdf')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              text: 'FORM GST ASMT-10 Discrepancy Notice extracted from file',
              filename: 'test_notice.pdf',
              charCount: 56,
            }),
        })
      }
      if (url.includes('/api/draft-reply')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              success: true,
              draft: {
                noticeReference: 'ASMT10/DL/2024/0912',
                taxpayerGstin: '07TESTU9999R1Z9',
                taxpayerName: 'Apex Synthetic Supplies',
                issuingAuthority: 'Office of the Assistant Commissioner',
                dateOfReply: '2024-11-20',
                subject: 'Reply to Notice ASMT10/DL/2024/0912',
                openingStatement: 'Acknowledgement of notice',
                factualSubmissions: ['Fact 1'],
                statutoryGrounds: [{ provision: 'Section 16', explanation: 'Complied' }],
                enclosedDocuments: ['Invoices'],
                prayerOrReliefSought: 'Drop demand',
                caEscalationWarning: null,
                fullReplyText: 'To the Proper Officer...',
              },
            }),
        })
      }
      return Promise.reject(new Error('Unknown URL'))
    }) as unknown as typeof fetch
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  it('renders intake area, sample buttons, and character count', () => {
    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    expect(screen.getByTestId('notice-analyzer')).toBeInTheDocument()
    expect(screen.getByTestId('sample-asmt10-btn')).toBeInTheDocument()
    expect(screen.getByTestId('sample-drc01-btn')).toBeInTheDocument()
    expect(screen.getByTestId('notice-input-textarea')).toBeInTheDocument()
    expect(screen.getByTestId('analyze-notice-btn')).toBeDisabled()
  })

  it('loads sample notice text when sample button is clicked', () => {
    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    const asmt10Btn = screen.getByTestId('sample-asmt10-btn')
    expect(asmt10Btn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(asmt10Btn)

    expect(asmt10Btn).toHaveAttribute('aria-pressed', 'true')
    expect(asmt10Btn.className).toContain('border-indigo-600')

    const textarea = screen.getByTestId('notice-input-textarea') as HTMLTextAreaElement
    expect(textarea.value).toContain('FORM GST ASMT-10')
    expect(screen.getByTestId('analyze-notice-btn')).not.toBeDisabled()
  })

  it('reads a TXT notice locally and opens privacy review and populates notice text and success pill', async () => {
    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    const fileInput = screen.getByTestId('pdf-file-input')
    const sampleFile = new File(['sample content'], 'test_notice.txt', { type: 'text/plain' })
    jest.mocked(extractNotice).mockResolvedValueOnce({
      kind: 'text',
      name: 'test_notice.txt',
      pages: [
        {
          number: 1,
          mode: 'digital',
          lines: [{ text: 'FORM GST ASMT-10 Discrepancy Notice extracted from file' }],
        },
      ],
    })

    fireEvent.change(fileInput, { target: { files: [sampleFile] } })

    await waitFor(() => {
      expect(screen.getByTestId('upload-success-pill')).toBeInTheDocument()
    })

    const textarea = screen.getByTestId('notice-input-textarea') as HTMLTextAreaElement
    expect(textarea.value).toContain('FORM GST ASMT-10 Discrepancy Notice extracted from file')
    expect(screen.getByTestId('upload-success-pill')).toHaveTextContent('test_notice.txt')
  })

  it('highlights selected sample button border and toggles selection between samples', () => {
    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    const asmt10Btn = screen.getByTestId('sample-asmt10-btn')
    const drc01Btn = screen.getByTestId('sample-drc01-btn')
    const gstr3aBtn = screen.getByTestId('sample-gstr3a-btn')

    fireEvent.click(drc01Btn)
    expect(drc01Btn).toHaveAttribute('aria-pressed', 'true')
    expect(drc01Btn.className).toContain('border-red-400')
    expect(asmt10Btn).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(gstr3aBtn)
    expect(gstr3aBtn).toHaveAttribute('aria-pressed', 'true')
    expect(gstr3aBtn.className).toContain('border-amber-400')
    expect(drc01Btn).toHaveAttribute('aria-pressed', 'false')
  })

  it('submits notice and renders receipt summary, demand in ₹, and citations', async () => {
    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    const asmt10Btn = screen.getByTestId('sample-asmt10-btn')
    fireEvent.click(asmt10Btn)

    const analyzeBtn = screen.getByTestId('analyze-notice-btn')
    fireEvent.click(analyzeBtn)
    fireEvent.click(screen.getByTestId('privacy-confirm'))

    await waitFor(() => {
      expect(screen.getByTestId('receipt-summary')).toBeInTheDocument()
    })

    expect(screen.getByTestId('taxpayer-gstin')).toHaveTextContent('07TESTU9999R1Z9')
    expect(screen.getByTestId('amount-total')).toHaveTextContent('₹45,500')
    expect(screen.getByTestId('consistent-badge')).toBeInTheDocument()
    expect(screen.getByTestId('statutory-citations')).toBeInTheDocument()
  })

  it('opens reply drafter modal and triggers draft generation', async () => {
    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    fireEvent.click(screen.getByTestId('sample-asmt10-btn'))
    fireEvent.click(screen.getByTestId('analyze-notice-btn'))
    fireEvent.click(screen.getByTestId('privacy-confirm'))

    await waitFor(() => {
      expect(screen.getByTestId('open-draft-modal-btn')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('open-draft-modal-btn'))
    expect(screen.getByTestId('draft-reply-modal')).toBeInTheDocument()

    const generateBtn = screen.getByTestId('generate-draft-btn')
    fireEvent.click(generateBtn)

    await waitFor(() => {
      expect(screen.getByTestId('draft-reply-text')).toBeInTheDocument()
    })

    expect(screen.getByTestId('draft-reply-text')).toHaveTextContent('To the Proper Officer')
  })

  it('opens export summary modal and carries over generated draft reply', async () => {
    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    fireEvent.click(screen.getByTestId('sample-asmt10-btn'))
    fireEvent.click(screen.getByTestId('analyze-notice-btn'))
    fireEvent.click(screen.getByTestId('privacy-confirm'))

    await waitFor(() => {
      expect(screen.getByTestId('open-draft-modal-btn')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('open-draft-modal-btn'))
    fireEvent.click(screen.getByTestId('generate-draft-btn'))

    await waitFor(() => {
      expect(screen.getByTestId('draft-reply-text')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('close-modal-btn'))
    fireEvent.click(screen.getByTestId('open-export-modal-btn'))

    expect(screen.getByTestId('export-summary-modal')).toBeInTheDocument()
    expect(screen.getByTestId('export-draft-reply-textarea')).toHaveValue(
      'To the Proper Officer...'
    )
    expect(screen.getByTestId('download-md-btn')).toBeDisabled()
  })

  it('ignores stale draft-reply completion after notice is invalidated for a new analysis', async () => {
    const { act } = await import('@testing-library/react')
    let releaseDraft!: () => void
    const pendingDraft = new Promise<void>(r => {
      releaseDraft = r
    })
    let analyzeCount = 0

    global.fetch = jest.fn(async (url: string) => {
      if (url.includes('/api/analyze')) {
        const idx = ++analyzeCount
        return {
          ok: true,
          json: async () => ({
            ...mockAnalysisData,
            analysisId: 'synthetic-case-' + idx,
            notice: {
              ...mockAnalysisData.notice,
              noticeReferenceNumber: idx === 1 ? 'FIRST-REF' : 'SECOND-REF',
            },
          }),
        }
      }
      if (url.includes('/api/draft-reply')) {
        await pendingDraft
        return {
          ok: true,
          json: async () => ({
            success: true,
            draft: { fullReplyText: 'STALE FIRST NOTICE DRAFT' },
          }),
        }
      }
      return { ok: false, json: async () => ({}) }
    }) as unknown as typeof fetch

    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    fireEvent.click(screen.getByTestId('sample-asmt10-btn'))
    fireEvent.click(screen.getByTestId('analyze-notice-btn'))
    fireEvent.click(screen.getByTestId('privacy-confirm'))
    await waitFor(() => expect(screen.getByText('FIRST-REF')).toBeInTheDocument())

    fireEvent.click(screen.getByTestId('open-draft-modal-btn'))
    fireEvent.click(screen.getByTestId('generate-draft-btn'))

    // Start another analysis while draft request is still pending
    fireEvent.click(screen.getByTestId('sample-drc01-btn'))
    fireEvent.click(screen.getByTestId('analyze-notice-btn'))
    fireEvent.click(screen.getByTestId('privacy-confirm'))
    await waitFor(() => expect(screen.getByText('SECOND-REF')).toBeInTheDocument())

    await act(async () => {
      releaseDraft()
      await pendingDraft
    })

    fireEvent.click(screen.getByTestId('open-export-modal-btn'))
    expect(screen.getByTestId('export-draft-reply-textarea')).not.toHaveValue(
      'STALE FIRST NOTICE DRAFT'
    )
  })

  it('renders uncertain deadline badge when deadline info is missing or uncertain', async () => {
    const uncertainMock = {
      ...mockAnalysisData,
      deadline: {
        status: 'uncertain',
        formattedDate: null,
        remainingDays: null,
        isExpired: false,
        message: 'Check the deadline on your notice',
      },
    }
    const originalFetch = global.fetch
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('/api/analyze')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(uncertainMock),
        })
      }
      return originalFetch(url)
    })

    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    fireEvent.click(screen.getByTestId('sample-asmt10-btn'))
    fireEvent.click(screen.getByTestId('analyze-notice-btn'))
    fireEvent.click(screen.getByTestId('privacy-confirm'))

    await waitFor(() => {
      expect(screen.getByTestId('deadline-badge-uncertain')).toBeInTheDocument()
    })
    expect(screen.getByTestId('deadline-badge-uncertain')).toHaveTextContent(
      'Check the deadline on your notice'
    )
    expect(screen.queryByTestId('deadline-badge')).toBeNull()
    expect(screen.queryByText(/Days Left/i)).toBeNull()
    expect(screen.queryByText(/Response Expired/i)).toBeNull()

    global.fetch = originalFetch
  })

  it('renders explicit deadline date badge correctly when deadline is explicitly stated', async () => {
    const explicitMock = {
      ...mockAnalysisData,
      deadline: {
        status: 'explicit',
        formattedDate: '15 Dec 2024',
        remainingDays: 25,
        isExpired: false,
        message: '25 Days Left (15 Dec 2024)',
      },
    }
    const originalFetch = global.fetch
    global.fetch = jest.fn().mockImplementation((url: string) => {
      if (url.includes('/api/analyze')) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(explicitMock),
        })
      }
      return originalFetch(url)
    })

    render(<NoticeAnalyzer speechProvider="elevenlabs" />)
    fireEvent.click(screen.getByTestId('sample-asmt10-btn'))
    fireEvent.click(screen.getByTestId('analyze-notice-btn'))
    fireEvent.click(screen.getByTestId('privacy-confirm'))

    await waitFor(() => {
      expect(screen.getByTestId('deadline-badge')).toBeInTheDocument()
    })
    expect(screen.getByTestId('deadline-badge')).toHaveTextContent('15 Dec 2024')
    expect(screen.getByTestId('deadline-badge')).toHaveTextContent('25 Days Left')
    expect(screen.queryByTestId('deadline-badge-uncertain')).toBeNull()

    global.fetch = originalFetch
  })
})

it('ignores an older completion even when the transport ignores abort', async () => {
  const { act } = await import('@testing-library/react')
  let release!: () => void
  const pending = new Promise<void>(r => {
    release = r
  })
  let calls = 0
  let verifyCalls = 0
  global.fetch = jest.fn(async (url: RequestInfo | URL) => {
    if (String(url).includes('/api/sources/verify')) {
      verifyCalls++
      return {
        ok: true,
        json: async () => ({
          analysisId: 'ignored',
          overallStatus: 'reference_matched',
          checkedAt: '2026-12-05T00:00:00Z',
          references: [],
          claims: [],
          privateFactsNote: '',
        }),
      }
    }
    const first = ++calls === 1
    if (first) await pending
    return {
      ok: true,
      json: async () => ({
        ...mockAnalysisData,
        analysisId: first ? 'old-case' : 'new-case',
        notice: { ...mockAnalysisData.notice, noticeReferenceNumber: first ? 'OLD' : 'NEW' },
      }),
    }
  }) as unknown as typeof fetch
  render(<NoticeAnalyzer speechProvider="elevenlabs" />)
  const input = screen.getByTestId('notice-input-textarea'),
    submit = screen.getByTestId('analyze-notice-btn')
  for (const id of ['OLD', 'NEW']) {
    fireEvent.change(input, { target: { value: 'Synthetic notice for reference ' + id } })
    fireEvent.click(submit)
    fireEvent.click(screen.getByTestId('privacy-confirm'))
  }
  await screen.findByText('NEW')
  await act(async () => {
    release()
    await pending
  })
  expect(screen.queryByText('OLD')).not.toBeInTheDocument()
  const verifyBeforeLangSwitch = verifyCalls
  fireEvent.click(screen.getByTestId('tab-bn'))
  expect(calls).toBe(2)
  expect(verifyCalls).toBe(verifyBeforeLangSwitch)
})
