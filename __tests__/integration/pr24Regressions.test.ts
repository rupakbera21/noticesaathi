/** @jest-environment node */
import { NextRequest } from 'next/server'
import chunksData from '../../data/kb/chunks.json'
import { KbChunk } from '@/schemas/kb'
import { buildMask } from '@/features/privacy/mask'
import { AiOrchestrator } from '@/services/ai/orchestrator'
import { evaluateEscalation } from '@/domain/escalation'
import { checkTotalsConsistency } from '@/domain/totals'
import { resolveAnalysisDeadline } from '@/domain/dates'
import { extractWithRules } from '@/services/extract/ruleBasedExtract'
import { createInitialPersonalDetails, buildExportSummary } from '@/domain/exportSummary'
import { ReplyDrafter } from '@/services/ai/replyDrafter'
import { POST as analyzePost } from '@/app/api/analyze/route'

const kbChunks = chunksData as unknown as KbChunk[]
const orchestrator = new AiOrchestrator({ kbChunks })
const fixedClock = () => new Date('2026-01-10T06:00:00Z')
const DEFAULT_CHOICES = { revealed: new Set<string>(), phrases: [] as string[] }

interface FocusExpected {
  f?: boolean
  risk?: string
  escalate?: boolean
  day?: string | null
  status?: 'explicit' | 'derived' | 'uncertain'
  left?: number | null
  reason?: string
  amts?: [number | null, number | null, number | null, number | null]
  total?: number | null
  source?: string
  unver?: string[]
  ground?: boolean
  hidden?: boolean
  type?: string
  forms?: string[]
}

interface FocusCase {
  id: string
  text: string
  mask: boolean
  expected: FocusExpected
}

const FOCUS_CASES: FocusCase[] = [
  {
    id: 'focus/A1',
    text: 'FORM GST DRC-01\nTo,\nNeel Traders\nThe department alleges fraud and wilful suppression of facts.\nTax: Rs 1,000',
    mask: true,
    expected: {
      f: true,
      risk: 'CRITICAL',
      escalate: true,
      hidden: true,
      amts: [1000, null, null, null],
    },
  },
  {
    id: 'focus/A2',
    text: 'FORM GST ASMT-10\nTo,\nNeel Traders\nYou are directed to submit your reply by 15/01/2026.\nReply deadline: 28/01/2026',
    mask: true,
    expected: {
      day: null,
      status: 'uncertain',
      reason: 'conflicting_deadlines',
      left: null,
      hidden: true,
    },
  },
  {
    id: 'focus/B0',
    text: 'FORM GST ASMT-10\nReply deadline: 15/01/2026. Payment due date is extended to 28/01/2026.',
    mask: false,
    expected: { day: '15 Jan 2026' },
  },
  {
    id: 'focus/B1',
    text: 'FORM GST ASMT-10\nPayment due date is extended to 28/01/2026. Reply deadline: 15/01/2026.',
    mask: false,
    expected: { day: '15 Jan 2026' },
  },
  {
    id: 'focus/B2',
    text: 'FORM GST ASMT-10\nReply deadline: 15/01/2026.\nPayment due date is extended to 28/01/2026.',
    mask: false,
    expected: { day: '15 Jan 2026' },
  },
  {
    id: 'focus/B3',
    text: 'FORM GST ASMT-10\nReply deadline: 15/01/2026. The hearing date is postponed to 28/01/2026.',
    mask: false,
    expected: { day: '15 Jan 2026' },
  },
  {
    id: 'focus/B4',
    text: 'FORM GST ASMT-10\nReply deadline: 15/01/2026. Reply by 28/01/2026.',
    mask: false,
    expected: { day: null, status: 'uncertain', reason: 'conflicting_deadlines', left: null },
  },
  {
    id: 'focus/B5',
    text: 'FORM GST ASMT-10\nNotice Date: 01/01/2026\nPay tax within 30 days from the date of issue.',
    mask: false,
    expected: { day: null, status: 'uncertain' },
  },
  {
    id: 'focus/B6',
    text: 'FORM GST ASMT-10\nReply deadline: 12/01/2026. The reply deadline is hereby revised to 24/01/2026.',
    mask: false,
    expected: { day: '24 Jan 2026' },
  },
  {
    id: 'focus/C1',
    text: 'FORM GST ASMT-10\nNotice Date: 01/01/2026\nReply within 30 days from date of issue.\nReply deadline: 20/01/2026',
    mask: false,
    expected: { day: null, status: 'uncertain', reason: 'conflicting_deadlines', left: null },
  },
  {
    id: 'focus/C2',
    text: 'FORM GST ASMT-10\nNotice Date: 01/01/2026\nReply within 30 days from date of issue.\nReply deadline: 31/01/2026',
    mask: false,
    expected: { day: '31 Jan 2026', status: 'explicit' },
  },
  {
    id: 'focus/C3',
    text: 'FORM GST ASMT-10\nNotice Date: 01/01/2026\nDate of Service: 03/01/2026\nReply within 30 days from date of receipt.\nReply deadline: 20/01/2026',
    mask: false,
    expected: { day: null, status: 'uncertain', reason: 'conflicting_deadlines', left: null },
  },
  {
    id: 'focus/D0',
    text: 'FORM GST DRC-01\nThe proper officer found no fraud.',
    mask: false,
    expected: { f: false, risk: 'LOW', escalate: false },
  },
  {
    id: 'focus/D1',
    text: 'FORM GST DRC-01\nThe department found no fraud.',
    mask: false,
    expected: { f: false, risk: 'LOW', escalate: false },
  },
  {
    id: 'focus/D2',
    text: 'FORM GST DRC-01\nThe taxpayer denied fraud.',
    mask: false,
    expected: { f: false, risk: 'LOW', escalate: false },
  },
  {
    id: 'focus/D3',
    text: 'FORM GST DRC-01\nProceedings other than fraud.',
    mask: false,
    expected: { f: false, risk: 'LOW', escalate: false },
  },
  {
    id: 'focus/D4',
    text: 'FORM GST DRC-01\nThe taxpayer claimed a refund by fraud.',
    mask: false,
    expected: { f: true, risk: 'CRITICAL', escalate: true },
  },
  {
    id: 'focus/D5',
    text: 'FORM GST DRC-01\nThe taxpayer claimed an input tax credit by fraud.',
    mask: false,
    expected: { f: true, risk: 'CRITICAL', escalate: true },
  },
  {
    id: 'focus/D6',
    text: 'FORM GST DRC-01\nNo fraud was found, but the department alleges wilful suppression of facts.',
    mask: false,
    expected: { f: true, risk: 'CRITICAL', escalate: true },
  },
  {
    id: 'focus/D7',
    text: 'FORM GST DRC-01\nThe taxpayer denied fraud. The department alleges fraud.',
    mask: false,
    expected: { f: true, risk: 'CRITICAL', escalate: true },
  },
  {
    id: 'focus/E1',
    text: 'FORM GST DRC-01\nTax | Interest | Penalty | Total\n    | 10,000   | 5,000   | 6,00,000',
    mask: false,
    expected: { amts: [null, 10000, 5000, 600000], escalate: true },
  },
  {
    id: 'focus/E2',
    text: 'FORM GST DRC-01\n| Tax | Interest | Penalty | Total |\n| | 10,000 | 5,000 | 6,00,000 |',
    mask: false,
    expected: { amts: [null, 10000, 5000, 600000], escalate: true },
  },
  {
    id: 'focus/E3',
    text: 'FORM GST DRC-01\nTotal stated demand | 8O,000',
    mask: false,
    expected: { total: null, source: 'uncertain' },
  },
  {
    id: 'focus/E4',
    text: 'FORM GST DRC-01\nTax | Interest | Total\n| 200 | 200',
    mask: false,
    expected: { amts: [null, 200, null, 200] },
  },
  {
    id: 'focus/E5',
    text: 'FORM GST DRC-01\n| Tax | Interest | Total |\n| 100 | 500 | 6O0 |',
    mask: false,
    expected: { total: null, source: 'uncertain' },
  },
  {
    id: 'focus/F1',
    text: 'FORM GST ASMT-10\nSection 61 (2) and Rule 99 (2)',
    mask: false,
    expected: { ground: false, unver: ['Section 61(2)', 'Rule 99(2)'] },
  },
  {
    id: 'focus/F2',
    text: 'FORM GST DRC-01\nSection 73(5) of CGST Act. Under Section 735 and Rule 888.',
    mask: false,
    expected: { ground: false, unver: ['Section 735', 'Rule 888'] },
  },
  {
    id: 'focus/F3',
    text: 'FORM GST ASMT-10\nUnder Section 61 and Section 999, Rule 888.',
    mask: false,
    expected: { ground: false, unver: ['Section 999', 'Rule 888'] },
  },
  {
    id: 'focus/F4',
    text: 'FORM GST ASMT-10\nSubmit explanation in FORM GST ASMT-11.',
    mask: false,
    expected: { type: 'ASMT_10_SCRUTINY', forms: ['ASMT-10', 'ASMT-11'] },
  },
  {
    id: 'focus/F5',
    text: 'FORM GST ASMT-10\nSection 16 (2) (aa), Section 16 (2) (a), Rule 142 (1A)',
    mask: false,
    expected: { ground: false, unver: ['Section 16(2)(a)'] },
  },
]

describe('Appendix A — 30 focused checks (focus/*)', () => {
  test.each(FOCUS_CASES)('$id', async tc => {
    const maskRes = tc.mask ? buildMask(tc.text, DEFAULT_CHOICES) : null
    const inputText = maskRes ? maskRes.maskedText : tc.text

    const raw = extractWithRules(inputText)
    const orch = await orchestrator.extractNoticeFacts(inputText)
    const notice = orch.notice
    const deadline = resolveAnalysisDeadline(notice, fixedClock)
    const escalation = evaluateEscalation(notice)

    const exp = tc.expected
    if (exp.hidden !== undefined) {
      expect(inputText).not.toContain('Neel Traders')
    }
    if (exp.f !== undefined) {
      expect(notice.allegationsOfFraudOrWilfulSuppression).toBe(exp.f)
    }
    if (exp.risk !== undefined) {
      expect(escalation.riskLevel).toBe(exp.risk)
    }
    if (exp.escalate !== undefined) {
      expect(escalation.shouldEscalate).toBe(exp.escalate)
    }
    if (exp.day !== undefined) {
      expect(deadline.formattedDate).toBe(exp.day)
    }
    if (exp.status !== undefined) {
      expect(deadline.status).toBe(exp.status)
    }
    if (exp.left !== undefined) {
      expect(deadline.remainingDays).toBe(exp.left)
    }
    if (exp.reason !== undefined) {
      expect(notice.resolvedDeadline?.reason ?? deadline.reason).toBe(exp.reason)
    }
    if (exp.amts !== undefined) {
      expect([
        notice.taxDemand,
        notice.interestDemand,
        notice.penaltyDemand,
        notice.totalStatedDemand,
      ]).toEqual(exp.amts)
    }
    if (exp.total !== undefined) {
      expect(notice.totalStatedDemand).toBe(exp.total)
    }
    if (exp.source !== undefined) {
      expect(raw.sources.totalStatedDemand?.status).toBe(exp.source)
    }
    if (exp.unver !== undefined) {
      expect(new Set(orch.grounding.unverifiedCitations)).toEqual(new Set(exp.unver))
    }
    if (exp.ground !== undefined) {
      expect(orch.grounding.isFullyGrounded).toBe(exp.ground)
    }
    if (exp.type !== undefined) {
      expect(notice.noticeType).toBe(exp.type)
    }
    if (exp.forms !== undefined) {
      expect(new Set(notice.formsCited)).toEqual(new Set(exp.forms))
    }
  })
})

interface RepairCase {
  id: string
  input: string
  maskFirst?: boolean
  assert: (res: {
    rawText: string
    maskedText: string
    raw: ReturnType<typeof extractWithRules>
    notice: Awaited<ReturnType<typeof orchestrator.extractNoticeFacts>>['notice']
    grounding: Awaited<ReturnType<typeof orchestrator.extractNoticeFacts>>['grounding']
    deadline: ReturnType<typeof resolveAnalysisDeadline>
    escalation: ReturnType<typeof evaluateEscalation>
  }) => void
}

const REPAIR_CASES: RepairCase[] = [
  {
    id: 'repair/P1',
    input:
      'FORM GST DRC-01\nTo,\nNeel Traders\nSunrise Apartments\nSalt Lake\nKolkata 700091\nTax: Rs 5,000',
    maskFirst: true,
    assert: ({ maskedText, notice }) => {
      expect(maskedText).not.toContain('Neel Traders')
      expect(maskedText).not.toContain('Sunrise Apartments')
      expect(maskedText).not.toContain('Salt Lake')
      expect(maskedText).not.toContain('Kolkata 700091')
      expect(notice.taxDemand).toBe(5000)
    },
  },
  {
    id: 'repair/P2',
    input:
      'FORM GST DRC-01\nTo,\nNeel Traders\nFraud is alleged in the supply of goods to the local market.\nTax: Rs 1,000',
    maskFirst: true,
    assert: ({ maskedText, notice, escalation }) => {
      expect(maskedText).not.toContain('Neel Traders')
      expect(maskedText).toContain('Fraud is alleged in the supply of goods to the local market.')
      expect(notice.allegationsOfFraudOrWilfulSuppression).toBe(true)
      expect(escalation.riskLevel).toBe('CRITICAL')
      expect(escalation.shouldEscalate).toBe(true)
      expect(notice.taxDemand).toBe(1000)
    },
  },
  {
    id: 'repair/P3',
    input:
      'FORM GST DRC-01\nTo,\nNeel Traders\nFlat 2, Park Road. Submit your reply by 15/01/2026.\nReply deadline: 28/01/2026',
    maskFirst: true,
    assert: ({ maskedText, deadline, notice }) => {
      expect(maskedText).not.toContain('Neel Traders')
      expect(maskedText).not.toContain('Flat 2, Park Road')
      expect(maskedText).toContain('15/01/2026')
      expect(maskedText).toContain('28/01/2026')
      expect(deadline.status).toBe('uncertain')
      expect(notice.resolvedDeadline?.reason ?? deadline.reason).toBe('conflicting_deadlines')
      expect(deadline.formattedDate).toBeNull()
    },
  },
  {
    id: 'repair/P4',
    input:
      'FORM GST DRC-01\nAddress: 24 Park Road,\nYou are required to submit your reply by 15/01/2026.\nReply deadline: 28/01/2026',
    maskFirst: true,
    assert: ({ maskedText, deadline, notice }) => {
      expect(maskedText).not.toContain('24 Park Road')
      expect(maskedText).toContain('You are required to submit your reply by 15/01/2026.')
      expect(deadline.status).toBe('uncertain')
      expect(notice.resolvedDeadline?.reason ?? deadline.reason).toBe('conflicting_deadlines')
      expect(deadline.formattedDate).toBeNull()
    },
  },
  {
    id: 'repair/P5',
    input:
      'FORM GST DRC-01\r\nTo,\r\nNeel Traders\r\n12 Park Road\r\nKolkata 700091\r\nTax: Rs 1,000',
    maskFirst: true,
    assert: ({ maskedText, notice }) => {
      expect(maskedText).not.toContain('Neel Traders')
      expect(maskedText).not.toContain('12 Park Road')
      expect(maskedText).not.toContain('Kolkata 700091')
      expect(notice.taxDemand).toBe(1000)
    },
  },
  {
    id: 'repair/ep-dev-ctx-5',
    input:
      'Dear Shalini Placeholder,\nReference No: ASMT/RJ/2026/041\nPlease contact Dr. Rajesh Sample at +91 98111 22334 or rajesh.sample@mock.example.\nTax: Rs 9,500',
    maskFirst: true,
    assert: ({ maskedText, notice }) => {
      expect(maskedText).not.toContain('Shalini Placeholder')
      expect(maskedText).not.toContain('ASMT/RJ/2026/041')
      expect(maskedText).not.toContain('Rajesh Sample')
      expect(maskedText).not.toContain('98111')
      expect(maskedText).not.toContain('rajesh.sample@mock.example')
      expect(notice.taxDemand).toBe(9500)
    },
  },
  {
    id: 'repair/ep-held-14',
    input:
      '=== STATE TAX INTIMATION ===\nReference: INT/KL/2026/778\nNoticee: Malabar Mock Spice Co\nBusiness Address: 19 Spice Market Lane\nKozhikode 673001\nPAN: MOCKY-7788-Z\nPhone: (0495) 270 1234\nTax Demand: Rs 52,000',
    maskFirst: true,
    assert: ({ maskedText, notice }) => {
      expect(maskedText).not.toContain('INT/KL/2026/778')
      expect(maskedText).not.toContain('Malabar Mock Spice Co')
      expect(maskedText).not.toContain('19 Spice Market Lane')
      expect(maskedText).not.toContain('Kozhikode 673001')
      expect(maskedText).not.toContain('MOCKY-7788-Z')
      expect(maskedText).not.toContain('270 1234')
      expect(notice.taxDemand).toBe(52000)
    },
  },
  {
    id: 'repair/B1',
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026, payment due date is extended to 28/01/2026.',
    assert: ({ deadline }) => {
      expect(deadline.formattedDate).toBe('15 Jan 2026')
    },
  },
  {
    id: 'repair/B2',
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026. Payment\ndue date is extended to 28/01/2026.',
    assert: ({ deadline }) => {
      expect(deadline.formattedDate).toBe('15 Jan 2026')
    },
  },
  {
    id: 'repair/B3',
    input:
      'FORM GST ASMT-10\nReply deadline: 15/01/2026. The deadline is extended to 28/01/2026 for payment only.',
    assert: ({ deadline }) => {
      expect(deadline.formattedDate).toBe('15 Jan 2026')
    },
  },
  {
    id: 'repair/B4',
    input:
      'FORM GST ASMT-10\nNotice Date: 01/01/2026\nPayment must be made\nwithin 30 days from the date of issue.',
    assert: ({ deadline }) => {
      expect(deadline.formattedDate).toBeNull()
      expect(deadline.status).toBe('uncertain')
    },
  },
  {
    id: 'repair/C1',
    input:
      'FORM GST ASMT-10\nNotice Date: 01/01/2026\nDate of Service: 03/01/2026\nReply within 30 days from date of receipt.\nReply deadline: 02/02/2026',
    assert: ({ deadline, notice }) => {
      expect(deadline.formattedDate).toBe('02 Feb 2026')
      expect(notice.isReceiptBased).toBe(true)
    },
  },
  {
    id: 'repair/D1',
    input:
      'FORM GST DRC-01\nNo fraud was found but the department alleges wilful suppression of facts.',
    assert: ({ notice, escalation }) => {
      expect(notice.allegationsOfFraudOrWilfulSuppression).toBe(true)
      expect(escalation.riskLevel).toBe('CRITICAL')
      expect(escalation.shouldEscalate).toBe(true)
    },
  },
  {
    id: 'repair/D2',
    input: 'FORM GST DRC-01\nThe department has not alleged fraud.',
    assert: ({ notice, escalation }) => {
      expect(notice.allegationsOfFraudOrWilfulSuppression).toBe(false)
      expect(escalation.shouldEscalate).toBe(false)
    },
  },
  {
    id: 'repair/D3',
    input: 'FORM GST DRC-01\nThe taxpayer denies fraud.',
    assert: ({ notice, escalation }) => {
      expect(notice.allegationsOfFraudOrWilfulSuppression).toBe(false)
      expect(escalation.shouldEscalate).toBe(false)
    },
  },
  {
    id: 'repair/E1',
    input: 'FORM GST DRC-01\n| Tax | Interest | Total |\n| 100 | 500 | 6O0 |',
    assert: ({ notice, raw }) => {
      expect(notice.totalStatedDemand).toBeNull()
      expect(raw.sources.totalStatedDemand?.status).toBe('uncertain')
    },
  },
  {
    id: 'repair/E2',
    input: 'FORM GST DRC-01\nTotal: Rs 8, 00,000',
    assert: ({ notice, raw }) => {
      expect(notice.totalStatedDemand).toBeNull()
      expect(raw.sources.totalStatedDemand?.status).toBe('uncertain')
    },
  },
  {
    id: 'repair/E3',
    input: 'FORM GST DRC-01\nTotal: Rs 8,,000',
    assert: ({ notice, raw }) => {
      expect(notice.totalStatedDemand).toBeNull()
      expect(raw.sources.totalStatedDemand?.status).toBe('uncertain')
    },
  },
  {
    id: 'repair/E4',
    input: 'FORM GST DRC-01\nTax | Interest | Penalty | Total\n| 10,000 | 5,000 | 6,00,000 |',
    assert: ({ raw }) => {
      expect(raw.sources.totalStatedDemand?.status).toBe('uncertain')
    },
  },
  {
    id: 'repair/F1',
    input: 'FORM GST ASMT-10\nSection 61\n(2) and Rule 99\n(2)',
    assert: ({ grounding }) => {
      expect(grounding.isFullyGrounded).toBe(false)
      expect(new Set(grounding.unverifiedCitations)).toEqual(
        new Set(['Section 61(2)', 'Rule 99(2)'])
      )
    },
  },
  {
    id: 'repair/F2',
    input: 'FORM GST ASMT-10\nRule 1420 and Section 1229',
    assert: ({ grounding }) => {
      expect(grounding.isFullyGrounded).toBe(false)
      expect(new Set(grounding.unverifiedCitations)).toEqual(new Set(['Rule 1420', 'Section 1229']))
    },
  },
  {
    id: 'repair/F3',
    input: 'FORM GST ASMT-10\nSection 61 ( 2 ) and Rule 99 ( 2 )',
    assert: ({ grounding }) => {
      expect(grounding.isFullyGrounded).toBe(false)
      expect(new Set(grounding.unverifiedCitations)).toEqual(
        new Set(['Section 61(2)', 'Rule 99(2)'])
      )
    },
  },
  {
    id: 'repair/F4',
    input: 'FORM GST ASMT-10\nSection 61, 50,000 rupees',
    assert: ({ notice, grounding }) => {
      expect(notice.sectionsCited).toEqual(['Section 61'])
      expect(grounding.isFullyGrounded).toBe(true)
    },
  },
]

describe('Appendix B — 23 remaining cases (repair/*)', () => {
  test.each(REPAIR_CASES)('$id', async tc => {
    const maskRes = tc.maskFirst ? buildMask(tc.input, DEFAULT_CHOICES) : null
    const textForAnalysis = maskRes ? maskRes.maskedText : tc.input
    const raw = extractWithRules(textForAnalysis)
    const orch = await orchestrator.extractNoticeFacts(textForAnalysis)
    const deadline = resolveAnalysisDeadline(orch.notice, fixedClock)
    const escalation = evaluateEscalation(orch.notice)

    tc.assert({
      rawText: tc.input,
      maskedText: textForAnalysis,
      raw,
      notice: orch.notice,
      grounding: orch.grounding,
      deadline,
      escalation,
    })
  })
})

describe('Route POST /api/analyze integration for receipt anchor & conflicts', () => {
  it('focus/C3 via POST /api/analyze returns uncertain conflicting_deadlines', async () => {
    const text =
      'FORM GST ASMT-10\nNotice Date: 01/01/2026\nDate of Service: 03/01/2026\nReply within 30 days from date of receipt.\nReply deadline: 20/01/2026'
    const req = new NextRequest('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noticeText: text, processing: 'rules', language: 'en' }),
    })
    const res = await analyzePost(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.notice.resolvedDeadline.status).toBe('uncertain')
    expect(json.notice.resolvedDeadline.date).toBeNull()
    expect(json.notice.resolvedDeadline.reason).toBe('conflicting_deadlines')
  })

  it('repair/C1 via POST /api/analyze preserves isReceiptBased=true and 02 Feb 2026', async () => {
    const text =
      'FORM GST ASMT-10\nNotice Date: 01/01/2026\nDate of Service: 03/01/2026\nReply within 30 days from date of receipt.\nReply deadline: 02/02/2026'
    const req = new NextRequest('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noticeText: text, processing: 'rules', language: 'en' }),
    })
    const res = await analyzePost(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.notice.isReceiptBased).toBe(true)
    expect(json.notice.resolvedDeadline.status).toBe('explicit')
    expect(json.notice.resolvedDeadline.date).toBe('02 Feb 2026')
    expect(json.explanations.en).toContain('02 Feb 2026')
    expect(json.explanations.hi).toContain('02 Feb 2026')
    expect(json.explanations.bn).toContain('02 Feb 2026')

    const draft = await new ReplyDrafter().generateDraft(json.notice, fixedClock)
    expect(draft.text).toContain('02 Feb 2026')

    const exportSummary = buildExportSummary(
      {
        notice: json.notice,
        explanation: json.explanation,
        explanations: json.explanations,
        discrepancies: json.discrepancies,
        grounding: json.grounding,
        ruleSources: json.ruleSources,
        escalation: json.escalation,
      },
      createInitialPersonalDetails(json.notice),
      draft.text,
      fixedClock
    )
    expect(exportSummary.deadlineSnapshot.formattedDate).toBe('02 Feb 2026')
    expect(exportSummary.deadlineSnapshot.status).toBe('explicit')
  })
})

describe('Unseen wording/layout variants and paired legitimate controls', () => {
  it('unseen Path A: Noticee + generic Dear Sir + multiline building/locality + market prose', async () => {
    const text = [
      'FORM GST DRC-01',
      'Noticee: Horizon Mock Polymers',
      'Address: Emerald Tower,',
      'Sector 18',
      'Noida 201301',
      'Dear Sir,',
      'Misstatement is alleged in sales to the open market.',
      'Tax: Rs 12,500',
    ].join('\n')
    const masked = buildMask(text, DEFAULT_CHOICES).maskedText
    expect(masked).not.toContain('Horizon Mock Polymers')
    expect(masked).not.toContain('Emerald Tower')
    expect(masked).not.toContain('Sector 18')
    expect(masked).not.toContain('Noida 201301')
    expect(masked).toContain('Dear Sir,')
    expect(masked).toContain('Misstatement is alleged in sales to the open market.')
    const res = await orchestrator.extractNoticeFacts(masked)
    expect(res.notice.taxDemand).toBe(12500)
  })

  it('unseen Path B: appeal extension does not override reply deadline; paired genuine extension does', async () => {
    const appealExt =
      'FORM GST ASMT-10\nReply deadline: 19/01/2026; appeal filing due date is extended to 10/02/2026.'
    const r1 = await orchestrator.extractNoticeFacts(appealExt)
    expect(resolveAnalysisDeadline(r1.notice, fixedClock).formattedDate).toBe('19 Jan 2026')

    const genuineExt =
      'FORM GST ASMT-10\nReply deadline: 19/01/2026. The reply due date is hereby extended to 29/01/2026.'
    const r2 = await orchestrator.extractNoticeFacts(genuineExt)
    expect(resolveAnalysisDeadline(r2.notice, fixedClock).formattedDate).toBe('29 Jan 2026')
  })

  it('unseen Path C: manual receipt anchor preserved when explicit date is absent', async () => {
    const text =
      'FORM GST ASMT-10\nNotice Date: 01/01/2026\nDate of Service: 05/01/2026\nReply within 30 days from date of receipt.'
    const req = new NextRequest('http://localhost:3000/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noticeText: text, processing: 'rules', language: 'en' }),
    })
    const res = await analyzePost(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.notice.isReceiptBased).toBe(true)
    expect(json.notice.resolvedDeadline.status).toBe('derived')
  })

  it('unseen Path D: taxpayer refutes fraud (false) vs taxpayer refutes fraud, however revenue establishes suppression (true)', () => {
    const refuteOnly = extractWithRules('FORM GST DRC-01\nThe taxpayer refutes fraud.')
    expect(refuteOnly.hasFraudAllegations).toBe(false)

    const refutePlusAllege = extractWithRules(
      'FORM GST DRC-01\nThe taxpayer refutes fraud however the revenue establishes wilful suppression of facts.'
    )
    expect(refutePlusAllege.hasFraudAllegations).toBe(true)
  })

  it('unseen Path E: valid ₹1,25,000.50 paise vs rejected trailing fragment Rs 1,25,000.50abc', () => {
    const valid = extractWithRules('FORM GST DRC-01\nTotal: ₹1,25,000.50')
    expect(valid.detectedTotalAmount).toBe(125000.5)
    expect(valid.sources.totalStatedDemand?.status).toBe('stated')

    const bad = extractWithRules('FORM GST DRC-01\nTotal: Rs 1,25,000.50abc')
    expect(bad.detectedTotalAmount).toBeNull()
    expect(bad.sources.totalStatedDemand?.status).toBe('uncertain')
  })

  it('unseen Path F: nested subsection Section 16(2)(aa) grounded vs Section 73(1)(a) unverified', async () => {
    const res = await orchestrator.extractNoticeFacts(
      'FORM GST DRC-01\nSection 16(2)(aa) and Section 73(1)(a)'
    )
    expect(res.grounding.isFullyGrounded).toBe(false)
    expect(res.grounding.groundedCitations).toContain('Section 16(2)(aa)')
    expect(res.grounding.unverifiedCitations).toEqual(['Section 73(1)(a)'])
  })
})
