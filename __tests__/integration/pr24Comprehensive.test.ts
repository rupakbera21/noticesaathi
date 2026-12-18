/** @jest-environment node */
import { NextRequest } from 'next/server'
import chunksData from '../../data/kb/chunks.json'
import { KbChunk } from '@/schemas/kb'
import { buildMask } from '@/features/privacy/mask'
import { AiOrchestrator } from '@/services/ai/orchestrator'
import { evaluateEscalation } from '@/domain/escalation'
import { resolveAnalysisDeadline } from '@/domain/dates'
import { extractWithRules } from '@/services/extract/ruleBasedExtract'
import { createInitialPersonalDetails, buildExportSummaryData } from '@/domain/exportSummary'
import { ReplyDrafter } from '@/services/ai/replyDrafter'
import { POST as analyzePost } from '@/app/api/analyze/route'
import { GeneratedCase, GeneratedExpected, makeCases } from './pr24ComprehensiveGenerator'

const kbChunks = chunksData as unknown as KbChunk[]
const orchestrator = new AiOrchestrator({ kbChunks })
const fixedClock = () => new Date('2026-01-10T06:00:00Z')
const DEFAULT_CHOICES = { revealed: new Set<string>(), phrases: [] as string[] }

interface AppendixAExpected {
  explicitReply?: string
  hideAllRecipientAndAddressLines?: boolean
  taxDemand?: number
  interestDemand?: number
  penaltyDemand?: number
  totalStatedDemand?: number | null
  totalStatus?: 'stated' | 'absent' | 'uncertain'
  retainFullEvidence?: boolean
  allFourStated?: boolean
  affirmativeFraud?: boolean
  shouldEscalate?: boolean
  risk?: string
  sectionsCited?: string[]
  noExtraGroundedOrUnverifiedSections?: boolean
}

interface AppendixACase {
  id: number
  input: string
  expected: AppendixAExpected
}

const APPENDIX_A_CASES: AppendixACase[] = [
  {
    id: 1,
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026 and payment due date is extended to 28/01/2026.',
    expected: { explicitReply: '15 Jan 2026' },
  },
  {
    id: 2,
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026 and the payment due date is extended to 28/01/2026.',
    expected: { explicitReply: '15 Jan 2026' },
  },
  {
    id: 3,
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026\nPayment due date is extended to 28/01/2026.',
    expected: { explicitReply: '15 Jan 2026' },
  },
  {
    id: 4,
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026. Payment due date is extended to 28/01/2026.',
    expected: { explicitReply: '15 Jan 2026' },
  },
  {
    id: 5,
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026. The reply deadline is extended to 28/01/2026.',
    expected: { explicitReply: '28 Jan 2026' },
  },
  {
    id: 6,
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026\nThe payment deadline is extended to 28/01/2026.',
    expected: { explicitReply: '15 Jan 2026' },
  },
  {
    id: 7,
    input:
      'FORM GST DRC-01\nTo,\nNeel Traders\n12 Park Street\nThe Residency\nKolkata 700091\nTax: Rs 5,000',
    expected: { hideAllRecipientAndAddressLines: true, taxDemand: 5000 },
  },
  {
    id: 8,
    input:
      'FORM GST DRC-01\nTo,\nNeel Traders\n12 Park Street\nSalt Lake\nKolkata 700091\nTax: Rs 5,000',
    expected: { hideAllRecipientAndAddressLines: true, taxDemand: 5000 },
  },
  {
    id: 9,
    input: 'FORM GST DRC-01\nThere is no evidence of fraud.',
    expected: { affirmativeFraud: false, shouldEscalate: false, risk: 'LOW' },
  },
  {
    id: 10,
    input: 'FORM GST DRC-01\nFraud was not alleged.',
    expected: { affirmativeFraud: false, shouldEscalate: false, risk: 'LOW' },
  },
  {
    id: 11,
    input: 'FORM GST DRC-01\nThere is evidence of fraud.',
    expected: { affirmativeFraud: true, shouldEscalate: true, risk: 'CRITICAL' },
  },
  {
    id: 12,
    input: 'FORM GST DRC-01\nTotal stated demand | 8 O,000',
    expected: { totalStatedDemand: null, totalStatus: 'uncertain', retainFullEvidence: true },
  },
  {
    id: 13,
    input: 'FORM GST DRC-01\nTotal stated demand: Rs 8 00 000',
    expected: { totalStatedDemand: null, totalStatus: 'uncertain', retainFullEvidence: true },
  },
  {
    id: 14,
    input: 'FORM GST DRC-01\nTotal stated demand: Rs 8,00,000. Reply by 15/01/2026.',
    expected: { totalStatedDemand: 800000, totalStatus: 'stated', explicitReply: '15 Jan 2026' },
  },
  {
    id: 15,
    input: 'FORM GST DRC-01\nTax: Rs 1,000, Interest: Rs 200, Penalty: Rs 50, Total: Rs 1,250',
    expected: {
      taxDemand: 1000,
      interestDemand: 200,
      penaltyDemand: 50,
      totalStatedDemand: 1250,
      allFourStated: true,
      shouldEscalate: false,
    },
  },
  {
    id: 16,
    input: 'FORM GST DRC-01\nTax: Rs 1,000. Interest: Rs 200. Penalty: Rs 50. Total: Rs 1,250.',
    expected: {
      taxDemand: 1000,
      interestDemand: 200,
      penaltyDemand: 50,
      totalStatedDemand: 1250,
      allFourStated: true,
      shouldEscalate: false,
    },
  },
  {
    id: 17,
    input: 'FORM GST DRC-01\nTax: Rs 1,000\nInterest: Rs 200\nPenalty: Rs 50\nTotal: Rs 1,250',
    expected: {
      taxDemand: 1000,
      interestDemand: 200,
      penaltyDemand: 50,
      totalStatedDemand: 1250,
      allFourStated: true,
      shouldEscalate: false,
    },
  },
  {
    id: 18,
    input: 'FORM GST DRC-01\nSection 73, 2026',
    expected: { sectionsCited: ['Section 73'], noExtraGroundedOrUnverifiedSections: true },
  },
  {
    id: 19,
    input: 'FORM GST DRC-01\nUnder Section 61, 15/01/2026 is the reply deadline.',
    expected: { sectionsCited: ['Section 61'], noExtraGroundedOrUnverifiedSections: true },
  },
  {
    id: 20,
    input: 'FORM GST DRC-01\nUnder Section 61, 50% of the amount was paid.',
    expected: { sectionsCited: ['Section 61'], noExtraGroundedOrUnverifiedSections: true },
  },
  {
    id: 21,
    input: 'FORM GST DRC-01\nUnder Section 61, 50.00 rupees were paid.',
    expected: { sectionsCited: ['Section 61'], noExtraGroundedOrUnverifiedSections: true },
  },
]

function assertAppendixA(
  exp: AppendixAExpected,
  maskedText: string,
  raw: ReturnType<typeof extractWithRules>,
  orch: Awaited<ReturnType<typeof orchestrator.extractNoticeFacts>>,
  deadline: ReturnType<typeof resolveAnalysisDeadline>,
  escalation: ReturnType<typeof evaluateEscalation>
) {
  const { notice, grounding } = orch
  if (exp.explicitReply !== undefined) {
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe(exp.explicitReply)
  }
  if (exp.hideAllRecipientAndAddressLines) {
    for (const pii of ['Neel Traders', '12 Park Street', 'Kolkata', '700091']) {
      expect(maskedText).not.toContain(pii)
    }
    expect(maskedText).not.toContain('The Residency')
    expect(maskedText).not.toContain('Salt Lake')
  }
  if (exp.taxDemand !== undefined) expect(notice.taxDemand).toBe(exp.taxDemand)
  if (exp.interestDemand !== undefined) expect(notice.interestDemand).toBe(exp.interestDemand)
  if (exp.penaltyDemand !== undefined) expect(notice.penaltyDemand).toBe(exp.penaltyDemand)
  if (exp.totalStatedDemand !== undefined) {
    expect(notice.totalStatedDemand).toBe(exp.totalStatedDemand)
  }
  if (exp.totalStatus !== undefined) {
    expect(raw.sources.totalStatedDemand?.status).toBe(exp.totalStatus)
  }
  if (exp.retainFullEvidence) {
    expect(raw.sources.totalStatedDemand?.phrase).toMatch(/8\s*O,000|8\s+00\s+000/)
  }
  if (exp.allFourStated) {
    for (const k of ['taxDemand', 'interestDemand', 'penaltyDemand', 'totalStatedDemand']) {
      expect(raw.sources[k]?.status).toBe('stated')
    }
  }
  if (exp.affirmativeFraud !== undefined) {
    expect(notice.allegationsOfFraudOrWilfulSuppression).toBe(exp.affirmativeFraud)
  }
  if (exp.shouldEscalate !== undefined) expect(escalation.shouldEscalate).toBe(exp.shouldEscalate)
  if (exp.risk !== undefined) expect(escalation.riskLevel).toBe(exp.risk)
  if (exp.sectionsCited !== undefined) expect(notice.sectionsCited).toEqual(exp.sectionsCited)
  if (exp.noExtraGroundedOrUnverifiedSections) {
    expect(grounding.groundedCitations.filter(c => c.startsWith('Section'))).toEqual(
      exp.sectionsCited
    )
    expect(grounding.unverifiedCitations.filter(c => c.startsWith('Section'))).toEqual([])
  }
}

function assertAppendixBAmountsAndPrivacy(
  exp: GeneratedExpected,
  maskedText: string,
  raw: ReturnType<typeof extractWithRules>,
  notice: Awaited<ReturnType<typeof orchestrator.extractNoticeFacts>>['notice']
) {
  if (exp.amounts) {
    expect([
      notice.taxDemand,
      notice.interestDemand,
      notice.penaltyDemand,
      notice.totalStatedDemand,
    ]).toEqual(exp.amounts)
    for (const k of ['taxDemand', 'interestDemand', 'penaltyDemand', 'totalStatedDemand']) {
      expect(raw.sources[k]?.status).toBe('stated')
    }
  }
  if (exp.tax !== undefined) expect(notice.taxDemand).toBe(exp.tax)
  if (exp.unreadable !== undefined) {
    expect(notice.totalStatedDemand).toBeNull()
    expect(raw.sources.totalStatedDemand?.status).toBe('uncertain')
    expect(raw.sources.totalStatedDemand?.phrase).toContain(exp.unreadable)
  }
  if (exp.privateLines) {
    for (const line of exp.privateLines) {
      expect(maskedText).not.toContain(line)
    }
    expect(maskedText).not.toContain('700091')
  }
  if (exp.prose !== undefined) expect(maskedText).toContain(exp.prose)
}

function assertAppendixBLogic(
  exp: GeneratedExpected,
  orch: Awaited<ReturnType<typeof orchestrator.extractNoticeFacts>>,
  deadline: ReturnType<typeof resolveAnalysisDeadline>,
  escalation: ReturnType<typeof evaluateEscalation>
) {
  const { notice, grounding } = orch
  if (exp.reply !== undefined) {
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe(exp.reply)
  }
  if (exp.fraud !== undefined) {
    expect(notice.allegationsOfFraudOrWilfulSuppression).toBe(exp.fraud)
  }
  if (exp.escalate !== undefined) expect(escalation.shouldEscalate).toBe(exp.escalate)
  if (exp.refs !== undefined) {
    const combined = [...notice.sectionsCited, ...notice.rulesCited]
    expect(new Set(combined)).toEqual(new Set(exp.refs))
    if (exp.unverified) {
      expect(grounding.isFullyGrounded).toBe(false)
      expect(new Set(grounding.unverifiedCitations)).toEqual(new Set(exp.refs))
      expect(grounding.groundedCitations.filter(c => !notice.formsCited.includes(c))).toEqual([])
    } else {
      expect(
        new Set(grounding.groundedCitations.filter(c => !notice.formsCited.includes(c)))
      ).toEqual(new Set(exp.refs))
      expect(grounding.unverifiedCitations).toEqual([])
    }
  }
}

const APPENDIX_B_CASES: GeneratedCase[] = makeCases()

describe('Appendix A — 21 fixed regression inputs', () => {
  test.each(APPENDIX_A_CASES)('appendixA/$id', async tc => {
    const maskedText = buildMask(tc.input, DEFAULT_CHOICES).maskedText
    const raw = extractWithRules(maskedText)
    const orch = await orchestrator.extractNoticeFacts(maskedText)
    const deadline = resolveAnalysisDeadline(orch.notice, fixedClock)
    const escalation = evaluateEscalation(orch.notice)
    assertAppendixA(tc.expected, maskedText, raw, orch, deadline, escalation)
  })
})

describe('Appendix B — 166 synthetic variations', () => {
  it('generates 166 rows with unique IDs and 166 unique inputs', () => {
    expect(APPENDIX_B_CASES).toHaveLength(166)
    expect(new Set(APPENDIX_B_CASES.map(c => c.id)).size).toBe(166)
    expect(new Set(APPENDIX_B_CASES.map(c => c.input)).size).toBe(166)
  })

  test.each(APPENDIX_B_CASES)('$id', async tc => {
    const maskedText = buildMask(tc.input, DEFAULT_CHOICES).maskedText
    const raw = extractWithRules(maskedText)
    const orch = await orchestrator.extractNoticeFacts(maskedText)
    const deadline = resolveAnalysisDeadline(orch.notice, fixedClock)
    const escalation = evaluateEscalation(orch.notice)
    assertAppendixBAmountsAndPrivacy(tc.expected, maskedText, raw, orch.notice)
    assertAppendixBLogic(tc.expected, orch, deadline, escalation)
  })
})

describe('Assertion mutation checks (in-memory output mutation detection)', () => {
  it('detects wrong date, truncated amount, exposed private line, negation reversal, and false reference', async () => {
    const baseText =
      'FORM GST DRC-01\nTo,\nSeaside Test Traders\n17 North Road\nThe Heights\nKolkata 700091\nFraud was not alleged.\nSection 61, 50% of the amount was paid.\nTax: Rs 1,000, Interest: Rs 200, Penalty: Rs 50, Total: Rs 1,250.\nReply deadline: 12/03/2026\nPayment due date is extended to 24/03/2026.'
    const maskedText = buildMask(baseText, DEFAULT_CHOICES).maskedText
    const raw = extractWithRules(maskedText)
    const orch = await orchestrator.extractNoticeFacts(maskedText)
    const deadline = resolveAnalysisDeadline(orch.notice, fixedClock)
    const escalation = evaluateEscalation(orch.notice)
    const expected: GeneratedExpected = {
      privateLines: ['Seaside Test Traders', '17 North Road', 'The Heights', 'Kolkata 700091'],
      prose: 'Fraud was not alleged.',
      refs: ['Section 61'],
      amounts: [1000, 200, 50, 1250],
      fraud: false,
      escalate: false,
      reply: '12 Mar 2026',
    }

    // Wrong date mutation
    expect(() =>
      assertAppendixBLogic(
        expected,
        orch,
        { ...deadline, formattedDate: '24 Mar 2026' },
        escalation
      )
    ).toThrow()

    // Truncated amount mutation
    expect(() =>
      assertAppendixBAmountsAndPrivacy(expected, maskedText, raw, {
        ...orch.notice,
        totalStatedDemand: 1,
      })
    ).toThrow()

    // Exposed private line mutation
    expect(() =>
      assertAppendixBAmountsAndPrivacy(expected, maskedText + '\nThe Heights', raw, orch.notice)
    ).toThrow()

    // Negation reversal mutation
    expect(() =>
      assertAppendixBLogic(
        expected,
        {
          ...orch,
          notice: { ...orch.notice, allegationsOfFraudOrWilfulSuppression: true },
        },
        deadline,
        { ...escalation, shouldEscalate: true }
      )
    ).toThrow()

    // False reference mutation
    expect(() =>
      assertAppendixBLogic(
        expected,
        {
          ...orch,
          notice: { ...orch.notice, sectionsCited: ['Section 61', 'Section 50'] },
        },
        deadline,
        escalation
      )
    ).toThrow()
  })
})

describe('Interaction controls, POST /api/analyze downstream alignment, and 25k bounded processing', () => {
  it('runs both combined cases through POST /api/analyze and aligns EN/HI/BN, draft, and CA export', async () => {
    for (const c of APPENDIX_B_CASES.filter(x => x.group === 'combined')) {
      const maskedText = buildMask(c.input, DEFAULT_CHOICES).maskedText
      const req = new NextRequest('http://localhost:3000/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ noticeText: maskedText, processing: 'rules', language: 'en' }),
      })
      const res = await analyzePost(req)
      expect(res.status).toBe(200)
      const json = await res.json()
      expect(json.notice.resolvedDeadline.date).toBe('12 Mar 2026')
      expect(json.notice.allegationsOfFraudOrWilfulSuppression).toBe(false)
      expect(json.escalation.shouldEscalate).toBe(false)
      expect(json.notice.sectionsCited).toEqual(['Section 61'])
      expect(json.explanations.en).toContain('12 Mar 2026')
      expect(json.explanations.hi).toContain('12 Mar 2026')
      expect(json.explanations.bn).toContain('12 Mar 2026')

      const draft = await new ReplyDrafter().generateReply(json.notice, '')
      expect(draft.fullReplyText).toContain('12 Mar 2026')
      const summary = buildExportSummaryData({
        analysis: {
          notice: json.notice,
          totals: json.totals,
          deadline: resolveAnalysisDeadline(json.notice, fixedClock),
          escalation: json.escalation,
          explanation: json.explanation,
          citations: [],
        },
        personalDetails: createInitialPersonalDetails(json.notice),
        checklist: [],
        questionsForCa: [],
        draftReplyText: draft.fullReplyText,
      })
      expect(summary.deadline.formattedDate).toBe('12 Mar 2026')
      expect(summary.statedAmounts.rows.map(r => r.amount)).toEqual([1000, 200, 50, null, 1250])
    }
  })

  it('withholds uncertain date and malformed total across route, EN/HI/BN, draft, and CA export', async () => {
    const raw =
      'FORM GST DRC-01\nTotal stated demand | 8 O,000\nReply deadline: 15/01/2026.\nReply by 28/01/2026.'
    const req = new NextRequest('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noticeText: raw, processing: 'rules', language: 'en' }),
    })
    const res = await analyzePost(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.notice.totalStatedDemand).toBeNull()
    expect(json.notice.resolvedDeadline.status).toBe('uncertain')
    expect(json.notice.resolvedDeadline.date).toBeNull()
    expect(json.explanations.en).not.toContain('15 Jan 2026')
    expect(json.explanations.hi).not.toContain('15 Jan 2026')
    expect(json.explanations.bn).not.toContain('15 Jan 2026')

    const draft = await new ReplyDrafter().generateReply(json.notice, '')
    expect(draft.fullReplyText).not.toContain('15 Jan 2026')
    const summary = buildExportSummaryData({
      analysis: {
        notice: json.notice,
        totals: json.totals,
        deadline: resolveAnalysisDeadline(json.notice, fixedClock),
        escalation: json.escalation,
        explanation: json.explanation,
        citations: [],
      },
      personalDetails: createInitialPersonalDetails(json.notice),
      checklist: [],
      questionsForCa: [],
      draftReplyText: draft.fullReplyText,
    })
    expect(summary.deadline.formattedDate).toBeNull()
    expect(summary.deadline.status).toBe('uncertain')
    expect(summary.statedAmounts.rows.find(r => r.label.includes('Total'))?.amount).toBeNull()
  })

  it('preserves independence when mutating only address, payment date, or denial-to-allegation', async () => {
    const base =
      'FORM GST DRC-01\nTo,\nSeaside Test Traders\n17 North Road\nThe Heights\nKolkata 700091\nFraud was not alleged.\nSection 61, 50% of the amount was paid.\nTax: Rs 1,000, Interest: Rs 200, Penalty: Rs 50, Total: Rs 1,250.\nReply deadline: 12/03/2026\nPayment due date is extended to 24/03/2026.'
    const diffAddr = base.replace('The Heights', 'Lake Residency')
    const diffPay = base.replace('24/03/2026', '30/03/2026')
    const withFraud = base.replace('Fraud was not alleged.', 'The department alleges fraud.')

    const run = async (txt: string) => {
      const m = buildMask(txt, DEFAULT_CHOICES).maskedText
      const o = await orchestrator.extractNoticeFacts(m)
      return {
        m,
        o,
        d: resolveAnalysisDeadline(o.notice, fixedClock),
        e: evaluateEscalation(o.notice),
      }
    }
    const [rBase, rAddr, rPay, rFraud] = await Promise.all([
      run(base),
      run(diffAddr),
      run(diffPay),
      run(withFraud),
    ])
    expect(rAddr.d.formattedDate).toBe(rBase.d.formattedDate)
    expect(rAddr.o.notice.totalStatedDemand).toBe(rBase.o.notice.totalStatedDemand)
    expect(rPay.d.formattedDate).toBe(rBase.d.formattedDate)
    expect(rFraud.o.notice.allegationsOfFraudOrWilfulSuppression).toBe(true)
    expect(rFraud.e.shouldEscalate).toBe(true)
    expect(rFraud.o.notice.totalStatedDemand).toBe(rBase.o.notice.totalStatedDemand)
    expect(rFraud.o.notice.sectionsCited).toEqual(rBase.o.notice.sectionsCited)
    expect(rFraud.m).not.toContain('Seaside Test Traders')
  })

  it('processes 24,500-character stress input with repeated whitespace and malformed tokens cleanly', async () => {
    const filler =
      'Reference note   under Section 61, 50% remitted   against Total: Rs 8 00 000   and Payment due date is extended to 24/03/2026.\n'
    const header =
      'FORM GST DRC-01\nTo,\nNeel Traders\nThe Heights\nKolkata 700091\nReply deadline: 15/01/2026.\n'
    const longText = (header + filler.repeat(180)).slice(0, 24500)
    const masked = buildMask(longText, DEFAULT_CHOICES).maskedText
    expect(masked).not.toContain('Neel Traders')
    const orch = await orchestrator.extractNoticeFacts(masked)
    expect(resolveAnalysisDeadline(orch.notice, fixedClock).formattedDate).toBe('15 Jan 2026')
    expect(orch.notice.sectionsCited).toEqual(['Section 61'])
  })
})
