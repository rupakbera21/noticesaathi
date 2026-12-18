/** @jest-environment node */
import chunksData from '../../data/kb/chunks.json'
import { KbChunk } from '@/schemas/kb'
import { buildMask } from '@/features/privacy/mask'
import { AiOrchestrator } from '@/services/ai/orchestrator'
import { evaluateEscalation } from '@/domain/escalation'
import { resolveAnalysisDeadline } from '@/domain/dates'
import { extractWithRules } from '@/services/extract/ruleBasedExtract'

const kbChunks = chunksData as unknown as KbChunk[]
const orchestrator = new AiOrchestrator({ kbChunks })
const fixedClock = () => new Date('2026-01-10T06:00:00Z')
const DEFAULT_CHOICES = { revealed: new Set<string>(), phrases: [] as string[] }

describe('Frozen reserved validation set (1 per area + 1 combined)', () => {
  it('reserved/1-deadlines: appeal extension in reverse order leaves reply date untouched', async () => {
    const text =
      'FORM GST ASMT-10\nThe appeal deadline is extended to 18/04/2026, while response due on or before: 05/04/2026.'
    const orch = await orchestrator.extractNoticeFacts(text)
    const deadline = resolveAnalysisDeadline(orch.notice, fixedClock)
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('05 Apr 2026')
  })

  it('reserved/2-amounts: INR 9 00 000 malformed total is null+uncertain while valid INR amounts parse', async () => {
    const badText = 'FORM GST DRC-01\nTotal stated demand: INR 9 00 000'
    const badRaw = extractWithRules(badText)
    const badOrch = await orchestrator.extractNoticeFacts(badText)
    expect(badOrch.notice.totalStatedDemand).toBeNull()
    expect(badRaw.sources.totalStatedDemand?.status).toBe('uncertain')
    expect(badRaw.sources.totalStatedDemand?.phrase).toContain('9 00 000')

    const goodText =
      'FORM GST DRC-01\nTax: INR 2,500; Interest: INR 125.25; Penalty: INR 50; Total: INR 2,675.25'
    const goodOrch = await orchestrator.extractNoticeFacts(goodText)
    expect([
      goodOrch.notice.taxDemand,
      goodOrch.notice.interestDemand,
      goodOrch.notice.penaltyDemand,
      goodOrch.notice.totalStatedDemand,
    ]).toEqual([2500, 125.25, 50, 2675.25])
  })

  it('reserved/3-privacy: recipient block with The Arcade hides PII while keeping The department alleges visible', async () => {
    const text = [
      'FORM GST DRC-01',
      'To,',
      'Kaveri Mock Exports',
      '22 MG Road',
      'The Arcade',
      'Bengaluru 560001',
      'The department alleges wilful misstatement of turnover.',
      'Tax: INR 7,500',
    ].join('\n')
    const masked = buildMask(text, DEFAULT_CHOICES).maskedText
    for (const pii of ['Kaveri Mock Exports', '22 MG Road', 'The Arcade', 'Bengaluru', '560001']) {
      expect(masked).not.toContain(pii)
    }
    expect(masked).toContain('The department alleges wilful misstatement of turnover.')
    const orch = await orchestrator.extractNoticeFacts(masked)
    expect(orch.notice.taxDemand).toBe(7500)
    expect(orch.notice.allegationsOfFraudOrWilfulSuppression).toBe(true)
  })

  it('reserved/4-allegations: passive absence vs negated finding followed by wilful suppression', async () => {
    const nonFraud = 'FORM GST DRC-01\nSuppression of facts was not established in audit.'
    const r1 = await orchestrator.extractNoticeFacts(nonFraud)
    expect(r1.notice.allegationsOfFraudOrWilfulSuppression).toBe(false)
    expect(evaluateEscalation(r1.notice).shouldEscalate).toBe(false)

    const mixed =
      'FORM GST DRC-01\nFraud was not alleged in the scrutiny report, yet the proper officer alleges wilful suppression of facts.'
    const r2 = await orchestrator.extractNoticeFacts(mixed)
    expect(r2.notice.allegationsOfFraudOrWilfulSuppression).toBe(true)
    expect(evaluateEscalation(r2.notice).shouldEscalate).toBe(true)
    expect(evaluateEscalation(r2.notice).riskLevel).toBe('CRITICAL')
  })

  it('reserved/5-citations: ignores currency/percent/year after Rule 99 and preserves Section 735 unverified', async () => {
    const text =
      'FORM GST DRC-01\nUnder Rule 99, 75.50 rupees and 25% were deposited in 2025 alongside Section 735.'
    const orch = await orchestrator.extractNoticeFacts(text)
    expect(orch.notice.rulesCited).toEqual(['Rule 99'])
    expect(orch.notice.sectionsCited).toEqual(['Section 735'])
    expect(orch.grounding.isFullyGrounded).toBe(false)
    expect(orch.grounding.unverifiedCitations).toEqual(['Section 735'])
  })

  it('reserved/6-combined: all 5 areas interact cleanly under CRLF and masking', async () => {
    const text = [
      'FORM GST DRC-01',
      'To,',
      'Vindhya Sample Works',
      '88 Station Road',
      'The Enclave',
      'Pune 411001',
      'There is no evidence of fraud.',
      'Under Section 61, 40% was remitted in 2025.',
      'Tax: ₹3,200; Interest: ₹150; Penalty: ₹50; Total: ₹3,400',
      'Reply deadline: 09/04/2026; hearing date is extended to 22/04/2026.',
    ].join('\r\n')
    const masked = buildMask(text, DEFAULT_CHOICES).maskedText
    for (const pii of [
      'Vindhya Sample Works',
      '88 Station Road',
      'The Enclave',
      'Pune',
      '411001',
    ]) {
      expect(masked).not.toContain(pii)
    }
    expect(masked).toContain('There is no evidence of fraud.')
    const orch = await orchestrator.extractNoticeFacts(masked)
    const deadline = resolveAnalysisDeadline(orch.notice, fixedClock)
    const esc = evaluateEscalation(orch.notice)
    expect(orch.notice.sectionsCited).toEqual(['Section 61'])
    expect([
      orch.notice.taxDemand,
      orch.notice.interestDemand,
      orch.notice.penaltyDemand,
      orch.notice.totalStatedDemand,
    ]).toEqual([3200, 150, 50, 3400])
    expect(orch.notice.allegationsOfFraudOrWilfulSuppression).toBe(false)
    expect(esc.shouldEscalate).toBe(false)
    expect(deadline.status).toBe('explicit')
    expect(deadline.formattedDate).toBe('09 Apr 2026')
  })
})
