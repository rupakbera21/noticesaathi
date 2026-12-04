import {
  applyPersonalDetailsMask,
  buildDefaultEditableDraft,
  buildDocumentChecklist,
  buildExportSummaryData,
  buildQuestionsForCa,
  createInitialPersonalDetails,
  ExportAnalysisInput,
  maskGstin,
  redactTextWithPersonalDetails,
  resolveReviewedDeadline,
} from './exportSummary'
import { formatExportAsHtml, formatExportAsMarkdown, formatExportAsText } from './exportFormatters'
import { ExtractedNotice, NoticeType } from '@/schemas/notice'

const baseNotice: ExtractedNotice = {
  noticeType: 'ASMT_10_SCRUTINY',
  noticeTypeDescription: 'Scrutiny of Returns (ASMT-10)',
  issuingAuthority: 'Proper Officer, CGST Delhi',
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
  suggestedDocuments: ['GSTR-2B ITC reconciliation sheet', 'Original supplier tax invoices'],
  statedGrounds: ['ITC mismatch between GSTR-3B and GSTR-2B'],
  allegationsOfFraudOrWilfulSuppression: false,
  fraudStatus: 'unknown',
  extractionConfidence: 0.92,
  amountSources: {
    taxDemand: { status: 'stated', phrase: 'Tax: Rs 42,000' },
    interestDemand: { status: 'uncertain', phrase: 'Interest under Sec 50: unclear' },
  },
}

const baseAnalysis: ExportAnalysisInput = {
  notice: baseNotice,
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
    recommendedActions: ['Review the draft reply'],
  },
  citations: [
    {
      id: 'sec-61',
      identifier: 'Section 61',
      title: 'Scrutiny of returns',
      contentSnippet: 'The proper officer may scrutinize the return...',
      sourceUrl: 'https://cbic.gov.in/sec61',
      authority: 'CBIC',
    },
  ],
  explanation: 'Notice for 07TESTU9999R1Z9 (M/s Apex Synthetic Supplies) ref ASMT10/DL/2024/0912.',
  deadline: {
    status: 'uncertain',
    formattedDate: null,
    remainingDays: null,
    isExpired: false,
    message: 'Check the deadline on your notice',
  },
  orchestration: {
    providerUsed: 'Rules',
    discrepancyFlags: [],
    grounding: { unverifiedCitations: [] },
  },
}

describe('Export Summary Domain Logic', () => {
  it('masks GSTIN and sensitive personal details when masking is enabled', () => {
    expect(maskGstin('')).toBe('')
    expect(maskGstin('1234')).toBe('[MASKED GSTIN]')
    expect(maskGstin('07TESTU9999R1Z9')).toBe('07***********Z9')

    const initial = createInitialPersonalDetails(baseNotice)
    expect(applyPersonalDetailsMask(initial)).toEqual(initial)

    const masked = applyPersonalDetailsMask({ ...initial, maskSensitiveFields: true })
    expect(masked.taxpayerGstin).toBe('07***********Z9')
    expect(masked.taxpayerTradeName).toBe('[REDACTED TAXPAYER]')
    expect(masked.noticeReferenceNumber).toBe('[REDACTED REF]')

    const redacted = redactTextWithPersonalDetails(baseAnalysis.explanation, {
      ...initial,
      maskSensitiveFields: true,
    })
    expect(redacted).not.toContain('07TESTU9999R1Z9')
    expect(redacted).not.toContain('M/s Apex Synthetic Supplies')
    expect(redacted).not.toContain('ASMT10/DL/2024/0912')
    expect(redacted).toContain('07***********Z9')
  })

  it('preserves original deadline when dates are unchanged and recalculates when serviceDate is added', () => {
    const details = createInitialPersonalDetails(baseNotice)
    const unchanged = resolveReviewedDeadline(baseNotice, details, baseAnalysis.deadline)
    expect(unchanged.status).toBe('uncertain')

    const withServiceDate = resolveReviewedDeadline(
      baseNotice,
      { ...details, serviceDate: '2024-08-15' },
      baseAnalysis.deadline
    )
    expect(withServiceDate.status).toBe('derived')
    expect(withServiceDate.formattedDate).toBe('14 Sep 2024')
  })

  it('builds deduplicated document checklist including escalation items when flagged', () => {
    const basic = buildDocumentChecklist(baseNotice, baseAnalysis.escalation)
    expect(basic.some(d => d.source === 'Requested in notice')).toBe(true)
    expect(basic.some(d => d.source === 'Escalation')).toBe(false)

    const escalated = buildDocumentChecklist(baseNotice, {
      shouldEscalate: true,
      riskLevel: 'CRITICAL',
      reasons: ['Section 74 fraud allegation'],
      recommendedActions: [],
    })
    expect(escalated.some(d => d.source === 'Escalation')).toBe(true)
    expect(escalated.some(d => d.label.includes('Section 75(4)'))).toBe(true)
  })

  it('generates tailored CA questions across notice types, discrepancies, and uncertain deadlines', () => {
    const noticeTypes: NoticeType[] = [
      'ASMT_10_SCRUTINY',
      'DRC_01A',
      'DRC_01_DEMAND_NON_FRAUD',
      'DRC_01_DEMAND_FRAUD',
      'GSTR_3A_NON_FILER',
      'REG_17_REGISTRATION_CANCEL',
      'RFD_08_REFUND_SCN',
      'OTHER_GST_NOTICE',
    ]
    for (const noticeType of noticeTypes) {
      const qs = buildQuestionsForCa(
        {
          ...baseAnalysis,
          notice: { ...baseNotice, noticeType },
          totals: { ...baseAnalysis.totals, isConsistent: false, hasDiscrepancy: true },
          escalation: { ...baseAnalysis.escalation, shouldEscalate: true, riskLevel: 'HIGH' },
          orchestration: {
            providerUsed: 'GEMINI',
            discrepancyFlags: [{ message: 'Mismatch' }],
            grounding: { unverifiedCitations: ['Section 999'] },
          },
        },
        'uncertain'
      )
      expect(qs.length).toBeGreaterThanOrEqual(5)
    }
  })

  it('formats complete summary in Markdown, plain text, and XSS-safe HTML', () => {
    const details = createInitialPersonalDetails(baseNotice)
    const checklist = buildDocumentChecklist(baseNotice, baseAnalysis.escalation)
    checklist[0]!.checked = true
    const questions = buildQuestionsForCa(baseAnalysis, 'uncertain')
    const draftReplyText = buildDefaultEditableDraft(baseNotice, details, checklist)

    const summary = buildExportSummaryData({
      analysis: {
        ...baseAnalysis,
        notice: {
          ...baseNotice,
          taxpayerTradeName: 'Apex <script>alert(1)</script> & Co',
          fraudStatus: 'alleged',
          allegationsOfFraudOrWilfulSuppression: true,
        },
      },
      personalDetails: { ...details, taxpayerTradeName: 'Apex <script>alert(1)</script> & Co' },
      checklist,
      questionsForCa: questions,
      draftReplyText,
      generatedAtIso: '2026-12-04',
    })

    const md = formatExportAsMarkdown(summary)
    expect(md).toContain('# NoticeSaathi — GST Notice Summary')
    expect(md).toContain('₹45,500')
    expect(md).toContain('date of receipt/service')
    expect(md).toContain('Section 61')
    expect(md).toContain('[x] GSTR-2B reconciliation sheet')
    expect(md).toContain('DRAFT — requires factual and professional review')

    const txt = formatExportAsText(summary)
    expect(txt).toContain('NOTICESAATHI — GST NOTICE SUMMARY')
    expect(txt).toContain('QUESTIONS FOR YOUR CHARTERED ACCOUNTANT (CA)')

    const html = formatExportAsHtml(summary)
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co')
  })

  it('handles explicit, derived, expired, and empty notice fields cleanly', () => {
    const sparseNotice: ExtractedNotice = {
      ...baseNotice,
      issuingAuthority: null,
      taxpayerGstin: null,
      taxpayerTradeName: null,
      noticeReferenceNumber: null,
      noticeDate: null,
      taxPeriod: null,
      sectionsCited: [],
      rulesCited: [],
      formsCited: [],
      taxDemand: null,
      interestDemand: null,
      penaltyDemand: null,
      otherDemand: null,
      totalStatedDemand: null,
      replyDaysAllowed: null,
      isReceiptBased: false,
      deadlinePhrase: null,
      documentsRequested: ['', '  '],
      suggestedDocuments: undefined,
      statedGrounds: [],
      fraudStatus: 'denied',
      amountSources: undefined,
    }

    const details = createInitialPersonalDetails(sparseNotice)
    expect(
      applyPersonalDetailsMask({ ...details, maskSensitiveFields: true }).taxpayerTradeName
    ).toBe('')
    expect(redactTextWithPersonalDetails('', { ...details, maskSensitiveFields: true })).toBe('')

    const checklist = buildDocumentChecklist(sparseNotice, baseAnalysis.escalation)
    expect(checklist.length).toBeGreaterThan(0)
    const defaultDraft = buildDefaultEditableDraft(sparseNotice, details, checklist)
    expect(defaultDraft).toContain('[List only documents actually enclosed]')

    const expiredDerived = buildExportSummaryData({
      analysis: {
        ...baseAnalysis,
        notice: { ...sparseNotice, noticeDate: '2024-01-01', replyDaysAllowed: 30 },
        totals: { ...baseAnalysis.totals, isConsistent: false, discrepancyMessage: null },
        citations: [],
        explanation: '',
        deadline: {
          status: 'derived',
          formattedDate: '31 Jan 2024',
          remainingDays: null,
          isExpired: true,
        },
        orchestration: {
          providerUsed: 'GEMINI',
          discrepancyFlags: [{ message: 'Flagged mismatch' }],
          grounding: { unverifiedCitations: ['Section 999'] },
        },
      },
      personalDetails: { ...details, noticeDate: '2024-01-01' },
      checklist,
      questionsForCa: ['Custom question?'],
      draftReplyText: defaultDraft,
    })

    expect(expiredDerived.noticeDetails.fraudStatusLabel).toBe('Denied / Not alleged')
    expect(expiredDerived.deadline.summaryLabel).toContain('Response Expired (31 Jan 2024)')
    expect(
      expiredDerived.deadline.uncertainties.some(
        u => u.includes('appeared') || u.includes('passed')
      )
    ).toBe(true)

    const md = formatExportAsMarkdown(expiredDerived)
    expect(md).toContain('Unverified references')
    expect(md).toContain('No explanation generated.')

    const explicitSummary = buildExportSummaryData({
      analysis: {
        ...baseAnalysis,
        notice: { ...sparseNotice, replyDeadlineDate: '2026-12-20' },
        deadline: {
          status: 'explicit',
          formattedDate: '20 Dec 2026',
          remainingDays: 16,
          isExpired: false,
        },
      },
      personalDetails: details,
      checklist,
      questionsForCa: [],
      draftReplyText: 'Simple draft',
    })
    expect(explicitSummary.deadline.summaryLabel).toBe('Stated: 16 Days Left (20 Dec 2026)')

    const nonReceiptUncertain = buildExportSummaryData({
      analysis: {
        ...baseAnalysis,
        notice: sparseNotice,
        citations: [],
        deadline: { formattedDate: null, remainingDays: null, isExpired: false },
      },
      personalDetails: details,
      checklist,
      questionsForCa: [],
      draftReplyText: 'Simple draft',
    })
    expect(nonReceiptUncertain.deadline.status).toBe('uncertain')
    expect(nonReceiptUncertain.deadline.uncertainties[0]).toContain('Verify the due date directly')
    expect(formatExportAsMarkdown(nonReceiptUncertain)).toContain(
      'No statutory citations retrieved.'
    )
  })

  it('redacts both original and reviewed identifiers across all exported text sections when masking is enabled', () => {
    const details = {
      ...createInitialPersonalDetails(baseNotice),
      taxpayerTradeName: 'Corrected Trade Name Ltd',
      taxpayerGstin: '29NEWGS1234R1Z5',
      noticeReferenceNumber: 'NEW/REF/2026/01',
      maskSensitiveFields: true,
    }
    const summary = buildExportSummaryData({
      analysis: {
        ...baseAnalysis,
        notice: {
          ...baseNotice,
          statedGrounds: ['Mismatch for 07TESTU9999R1Z9 and Corrected Trade Name Ltd'],
          deadlinePhrase: 'within 30 days of ASMT10/DL/2024/0912',
          amountSources: {
            taxDemand: {
              status: 'uncertain',
              phrase: 'Tax for M/s Apex Synthetic Supplies unclear',
            },
          },
        },
        totals: {
          ...baseAnalysis.totals,
          isConsistent: false,
          discrepancyMessage: 'Total mismatch for 29NEWGS1234R1Z5',
        },
        escalation: {
          shouldEscalate: true,
          riskLevel: 'HIGH',
          reasons: ['High exposure for M/s Apex Synthetic Supplies'],
          recommendedActions: ['Verify ASMT10/DL/2024/0912 before filing'],
        },
        orchestration: {
          providerUsed: 'GEMINI',
          discrepancyFlags: [{ message: 'Flagged 07TESTU9999R1Z9 mismatch' }],
          grounding: { unverifiedCitations: [] },
        },
      },
      personalDetails: details,
      checklist: [
        {
          id: 'doc-1',
          label: 'Invoices for Corrected Trade Name Ltd (07TESTU9999R1Z9)',
          source: 'Requested in notice',
          checked: true,
        },
      ],
      questionsForCa: ['Confirm liability for NEW/REF/2026/01 and M/s Apex Synthetic Supplies?'],
      draftReplyText: 'Reply for 07TESTU9999R1Z9 / 29NEWGS1234R1Z5',
    })

    const md = formatExportAsMarkdown(summary)
    for (const secret of [
      '07TESTU9999R1Z9',
      '29NEWGS1234R1Z5',
      'M/s Apex Synthetic Supplies',
      'Corrected Trade Name Ltd',
      'ASMT10/DL/2024/0912',
      'NEW/REF/2026/01',
    ]) {
      expect(md).not.toContain(secret)
    }
    expect(md).toContain('07***********Z9')
    expect(md).toContain('29***********Z5')
    expect(md).toContain('[REDACTED TAXPAYER]')
    expect(md).toContain('[REDACTED REF]')
  })
})
