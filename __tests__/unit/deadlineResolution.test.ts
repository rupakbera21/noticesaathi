/** @jest-environment node */
import fc from 'fast-check'
import {
  CONFLICTING_DEADLINE_MESSAGE,
  parseDateIST,
  resolveAnalysisDeadline,
  resolveNoticeDeadline,
} from '@/domain/dates'
import { extractWithRules } from '@/services/extract/ruleBasedExtract'
import { AiOrchestrator } from '@/services/ai/orchestrator'
import { ReplyDrafter } from '@/services/ai/replyDrafter'
import { buildDeadlineUncertainties, resolveReviewedDeadline } from '@/domain/exportSummary'
import chunksData from '../../data/kb/chunks.json'
import { KbChunk } from '@/schemas/kb'

const fixedClock = () => new Date('2026-01-10T06:00:00Z')
const chunks = chunksData as unknown as KbChunk[]

function resolveFromText(text: string) {
  const r = extractWithRules(text)
  return {
    r,
    deadline: resolveAnalysisDeadline(
      {
        noticeDate: r.issueDate,
        serviceDate: r.detectedServiceDate,
        replyDeadlineDate: r.detectedExplicitDeadline,
        replyDaysAllowed: r.replyDaysAllowed,
        deadlinePhrase: r.deadlinePhrase,
        isReceiptBased: r.isReceiptBased,
        hasConflictingDeadlines: r.hasConflictingDeadlines,
        hasInvalidDeadlineDate: r.hasInvalidDeadlineDate,
      },
      fixedClock
    ),
  }
}

describe('Phase 5: Context-aware multiple reply deadline resolution', () => {
  it('1. resolves a single valid explicit reply deadline', () => {
    const { deadline } = resolveFromText('FORM GST ASMT-10\nReply on or before: 25/01/2026')
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('25 Jan 2026')
  })

  it('2. deduplicates repeated equivalent deadlines across formats', () => {
    const { deadline } = resolveFromText(
      'Reply on or before: 25/01/2026\nNote: Furnish reply by 25-01-2026 and submit reply by 25 Jan 2026.'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('25 Jan 2026')
  })

  it('3. marks two conflicting reply dates as uncertain without choosing first/earliest/latest', () => {
    const { deadline } = resolveFromText(
      'Reply on or before: 18/01/2026\nReply deadline: 28/01/2026'
    )
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
    expect(deadline.message).toBe(CONFLICTING_DEADLINE_MESSAGE)
  })

  it('4. marks three conflicting reply dates as uncertain', () => {
    const { deadline } = resolveFromText(
      'Reply on or before: 15/01/2026\nReply due date: 22/01/2026\nLast date for reply: 30/01/2026'
    )
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
  })

  it('5. marks conflicting dates in reverse order as uncertain', () => {
    const { deadline } = resolveFromText(
      'Reply deadline: 28/01/2026\nReply on or before: 18/01/2026'
    )
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
  })

  it('6. uses the revised date when a previous deadline is clearly extended', () => {
    const { deadline } = resolveFromText(
      'The previous reply deadline of 10 January 2026 is extended to 20 January 2026.'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('20 Jan 2026')
  })

  it('7. treats ambiguous extension wording ("may be extended") as conflicting/uncertain', () => {
    const { deadline } = resolveFromText(
      'Reply deadline: 15/01/2026. Reply deadline may be extended to 25/01/2026 on request.\nReply due date: 25/01/2026'
    )
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
  })

  it('8. uses the corrected/revised date when deadline is explicitly revised', () => {
    const { deadline } = resolveFromText(
      'Reply deadline: 12/01/2026.\nThe reply deadline is hereby revised to 24/01/2026.'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('24 Jan 2026')
  })

  it('9. ignores a hearing date preceding the reply date', () => {
    const { deadline } = resolveFromText(
      'Personal Hearing Date: 14/01/2026\nReply on or before: 29/01/2026'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('29 Jan 2026')
  })

  it('10. ignores a payment date preceding the reply date', () => {
    const { deadline } = resolveFromText('Payment due date: 14/01/2026\nReply deadline: 02/02/2026')
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('02 Feb 2026')
  })

  it('11. ignores unrelated historical dates preceding notice date', () => {
    const { deadline } = resolveFromText(
      'Return filed on 10/11/2024.\nNotice Date: 05/01/2026\nReply deadline: 04/02/2026'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('04 Feb 2026')
  })

  it('12. resolves receipt-based deadline when service date is present', () => {
    const { deadline } = resolveFromText(
      'Notice Date: 05/01/2026\nDate of Service: 09/01/2026\nSubmit reply within 30 days from the date of receipt.'
    )
    expect(deadline.status).toBe('derived')
    expect(deadline.formattedDate).toBe('08 Feb 2026')
  })

  it('13. returns uncertain for receipt-based deadline without service date (never substitutes issue date)', () => {
    const { deadline } = resolveFromText(
      'Notice Date: 05/01/2026\nSubmit reply within 30 days from the date of receipt.'
    )
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
  })

  it('14. resolves issue-based deadline when issue anchor and notice date are present', () => {
    const { deadline } = resolveFromText(
      'Notice Date: 12/01/2026\nRespond within 15 days from the date of issue of this notice.'
    )
    expect(deadline.status).toBe('derived')
    expect(deadline.formattedDate).toBe('27 Jan 2026')
  })

  it('15. returns uncertain for conflicting relative windows', () => {
    const { deadline } = resolveFromText(
      'Notice Date: 06/01/2026\nSubmit preliminary reply within 15 days from date of issue. Also furnish final submission within 30 days from date of issue.'
    )
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
  })

  it('16. retains explicit deadline when explicit and derived dates match', () => {
    const { deadline } = resolveFromText(
      'Notice Date: 01/01/2026\nReply within 30 days from date of issue.\nReply on or before: 31/01/2026'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('31 Jan 2026')
  })

  it('17. returns uncertain when explicit and derived dates materially conflict', () => {
    const res = resolveNoticeDeadline(
      {
        noticeDate: '01/01/2026',
        replyDaysAllowed: 30,
        replyDeadlineDate: '20/01/2026',
      },
      fixedClock
    )
    expect(res.status).toBe('uncertain')
    expect(res.formattedDate).toBeNull()
    expect(res.message).toBe(CONFLICTING_DEADLINE_MESSAGE)
  })

  it('18. rejects invalid calendar dates such as 31/02/2026 without rollover', () => {
    expect(() => parseDateIST('31/02/2026')).toThrow('Invalid calendar date')
    expect(() => parseDateIST('31 Feb 2026')).toThrow('Invalid calendar date')
    const { deadline } = resolveFromText('Reply Deadline: 31/02/2026')
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
  })

  it('19. handles leap-year calculations accurately (2024 vs 2025)', () => {
    const leap = resolveFromText(
      'Notice Date: 15/02/2024\nReply within 30 days from the date of issue.'
    )
    expect(leap.deadline.status).toBe('derived')
    expect(leap.deadline.formattedDate).toBe('16 Mar 2024')

    const nonLeap = resolveFromText(
      'Notice Date: 15/02/2025\nReply within 30 days from the date of issue.'
    )
    expect(nonLeap.deadline.status).toBe('derived')
    expect(nonLeap.deadline.formattedDate).toBe('17 Mar 2025')
  })

  it('20. handles month and year boundaries accurately', () => {
    const { deadline } = resolveFromText(
      'Notice Date: 20/12/2025\nReply within 30 days from the date of issue.'
    )
    expect(deadline.status).toBe('derived')
    expect(deadline.formattedDate).toBe('19 Jan 2026')
  })

  it('21. handles dates distributed across pages', () => {
    const { deadline } = resolveFromText(
      '--- Page 1 ---\nFORM GST ASMT-10\nNotice Date: 05/01/2026\n--- Page 2 ---\nReply Deadline: 04/02/2026'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('04 Feb 2026')
  })

  it('22. does not combine multiple separate obligations into one definitive deadline', () => {
    const { deadline } = resolveFromText(
      'Submit GSTR-3B return within 15 days from date of issue.\nSubmit ASMT-11 explanation within 30 days from date of issue.'
    )
    expect(deadline.status).toBe('uncertain')
    expect(deadline.formattedDate).toBeNull()
  })

  it('23. excludes clearly historical deadlines when a current deadline is stated', () => {
    const { deadline } = resolveFromText(
      'Previous reply deadline: 05/01/2026.\nReply deadline: 25/01/2026.'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('25 Jan 2026')
  })

  it('24. handles masked identifiers adjacent to dates', () => {
    const { deadline } = resolveFromText(
      'GSTIN: [GSTIN_1]\nReference No: [REFERENCE_1]\nReply on or before: 25/01/2026'
    )
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('25 Jan 2026')
  })

  it('25. prevents provider output from overriding deterministic conflicting deadline uncertainty', async () => {
    const orch = new AiOrchestrator({ kbChunks: chunks })
    const res = await orch.extractNoticeFacts(
      'FORM GST ASMT-10\nReply on or before: 15/01/2026\nReply deadline: 28/01/2026'
    )
    const resolved = resolveAnalysisDeadline(res.notice, fixedClock)
    expect(resolved.status).toBe('uncertain')
    expect(resolved.formattedDate).toBeNull()
    res.notice.resolvedDeadline = {
      status: resolved.status,
      date: resolved.formattedDate,
      reason: resolved.reason,
    }

    // Downstream consistency: ReplyDrafter, ExportSummary, FallbackExplanation (EN/HI/BN)
    const drafter = new ReplyDrafter()
    const draft = await drafter.generateReply(res.notice, '')
    expect(draft.fullReplyText).toContain('uncertain')
    expect(draft.fullReplyText).not.toContain('15/01/2026')

    const details = {
      taxpayerGstin: '',
      taxpayerTradeName: '',
      noticeReferenceNumber: '',
      issuingAuthority: '',
      taxPeriod: '',
      noticeDate: '',
      serviceDate: '',
      maskSensitiveFields: false,
    }
    const reviewed = resolveReviewedDeadline(res.notice, details, {
      status: resolved.status,
      formattedDate: resolved.formattedDate,
      remainingDays: resolved.remainingDays,
      isExpired: resolved.isExpired,
      message: resolved.message,
    })
    expect(reviewed.status).toBe('uncertain')
    const uncertainties = buildDeadlineUncertainties(res.notice, details, reviewed)
    expect(uncertainties.some(u => u.includes('Multiple reply deadlines found'))).toBe(true)

    for (const lang of ['en', 'hi', 'bn'] as const) {
      const exp = await orch.generateExplanation(res.notice, 'Section 61', lang)
      expect(exp).not.toContain('15 Jan 2026')
      expect(exp).not.toContain('28 Jan 2026')
    }
  })

  it('permutation invariant: rearranging independent conflicting date clauses always yields uncertain', () => {
    const clauses = [
      'Reply on or before: 15/01/2026',
      'Reply deadline: 25/01/2026',
      'Personal Hearing Date: 18/01/2026',
    ]
    fc.assert(
      fc.property(fc.shuffledSubarray(clauses, { minLength: 3, maxLength: 3 }), ordered => {
        const text = `FORM GST ASMT-10\n${ordered.join('\n')}`
        const { deadline } = resolveFromText(text)
        expect(deadline.status).toBe('uncertain')
        expect(deadline.formattedDate).toBeNull()
        expect(deadline.message).toBe(CONFLICTING_DEADLINE_MESSAGE)
      }),
      { numRuns: 20 }
    )
  })

  it('distinguishes reply obligations from payment/hearing extensions and recognises reply by', () => {
    const payExt = resolveFromText(
      'Reply deadline: 15/01/2026. Payment due date is extended to 28/01/2026.'
    )
    expect(payExt.deadline.status).toBe('explicit')
    expect(payExt.deadline.formattedDate).toBe('15 Jan 2026')

    const payExtRev = resolveFromText(
      'Payment due date is extended to 28/01/2026. Reply deadline: 15/01/2026.'
    )
    expect(payExtRev.deadline.status).toBe('explicit')
    expect(payExtRev.deadline.formattedDate).toBe('15 Jan 2026')

    const replyByConflict = resolveFromText('Reply deadline: 15/01/2026. Reply by 28/01/2026.')
    expect(replyByConflict.deadline.status).toBe('uncertain')
    expect(replyByConflict.deadline.formattedDate).toBeNull()

    const payOnlyWindow = resolveFromText(
      'Notice Date: 01/01/2026\nPay tax within 30 days from the date of issue.'
    )
    expect(payOnlyWindow.deadline.status).toBe('uncertain')
    expect(payOnlyWindow.deadline.formattedDate).toBeNull()

    const hearingPostponed = resolveFromText(
      'Reply deadline: 15/01/2026. The hearing date is postponed to 28/01/2026.'
    )
    expect(hearingPostponed.deadline.status).toBe('explicit')
    expect(hearingPostponed.deadline.formattedDate).toBe('15 Jan 2026')
  })

  it('preserves relative anchor through full pipeline when explicit deadline also exists', async () => {
    const { POST } = await import('@/app/api/analyze/route')
    const { NextRequest } = await import('next/server')
    const conflictText =
      'FORM GST ASMT-10\nNotice Date: 01/01/2026\nReply within 30 days from date of issue.\nReply deadline: 20/01/2026'
    const req = new NextRequest('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ noticeText: conflictText, processing: 'rules', language: 'en' }),
    })
    const json = await (await POST(req)).json()
    expect(json.deadline.status).toBe('uncertain')
    expect(json.deadline.formattedDate).toBeNull()
    expect(json.notice.resolvedDeadline.reason).toBe('conflicting_deadlines')
    expect(json.explanation).not.toContain('20 Jan 2026')

    const matchingText =
      'FORM GST ASMT-10\nNotice Date: 01/01/2026\nReply within 30 days from date of issue.\nReply deadline: 31/01/2026'
    const reqMatch = new NextRequest('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ noticeText: matchingText, processing: 'rules', language: 'en' }),
    })
    const jsonMatch = await (await POST(reqMatch)).json()
    expect(jsonMatch.deadline.status).toBe('explicit')
    expect(jsonMatch.deadline.formattedDate).toBe('31 Jan 2026')
  })
})
