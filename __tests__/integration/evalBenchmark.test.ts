import fs from 'fs'
import path from 'path'
import { AiOrchestrator } from '@/services/ai/orchestrator'
import { evaluateEscalation } from '@/domain/escalation'
import { resolveNoticeDeadline, formatDateIST, parseDateIST } from '@/domain/dates'
import { checkTotalsConsistency } from '@/domain/totals'
import { KbChunk } from '@/schemas/kb'

interface SyntheticEvalItem {
  id: string
  title: string
  split?: 'legacy' | 'dev' | 'heldout'
  scenarioTags?: string[]
  rawText: string
  goldLabels: {
    noticeType: string
    taxDemand: number | null
    interestDemand: number | null
    penaltyDemand: number | null
    otherDemand?: number | null
    totalDemand: number | null
    deadlineStatus?: 'explicit' | 'derived' | 'uncertain'
    replyDeadlineDate?: string | null
    replyDaysAllowed: number | null
    conflictingDeadlines?: boolean
    shouldEscalateToCA: boolean
    sectionsCited: string[]
  }
}

interface RatioMetric {
  matched: number
  total: number
  pct: number | null
}

function ratio(matched: number, total: number): RatioMetric {
  return {
    matched,
    total,
    pct: total === 0 ? null : Math.round((matched / total) * 1000) / 10,
  }
}

function amountMatch(extracted: number | null | undefined, gold: number | null | undefined): boolean {
  if (gold === undefined) return true
  if (gold === null) return extracted === null || extracted === undefined
  if (extracted === null || extracted === undefined) return false
  return Math.abs(extracted - gold) <= 1
}

function toIsoDate(formatted: string | null): string | null {
  if (!formatted) return null
  try {
    const dt = parseDateIST(formatted)
    const y = dt.getUTCFullYear()
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
    const d = String(dt.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  } catch {
    return null
  }
}

// Legacy 4 notices keep their JSON objects untouched; map their known deadline expectations here.
const LEGACY_DEADLINE_GOLD: Record<string, { status: 'explicit' | 'derived' | 'uncertain'; date: string | null; conflict: boolean }> = {
  'syn-asmt10-001': { status: 'uncertain', date: null, conflict: false },
  'syn-drc01-fraud-002': { status: 'uncertain', date: null, conflict: false },
  'syn-gstr3a-003': { status: 'uncertain', date: null, conflict: false },
  'syn-drc01a-004': { status: 'uncertain', date: null, conflict: false },
}

function evaluateSingleNotice(item: SyntheticEvalItem, orchestrator: AiOrchestrator) {
  // Use synchronous rule-based path via extractNoticeFacts? extractNoticeFacts is async, so we run it in async test.
  // Placeholder replaced by async helper below.
  void item
  void orchestrator
  return null
}
void evaluateSingleNotice

async function evaluateItem(item: SyntheticEvalItem, orchestrator: AiOrchestrator) {
  const orch = await orchestrator.extractNoticeFacts(item.rawText)
  const n = orch.notice
  const phrase = n.deadlinePhrase ?? ''
  const issueAnchor =
    /\b(?:from|of)\s+(?:the\s+)?(?:date of (?:this |the )?notice|issue date|date of issue)\b/i.test(
      phrase
    )
  const receiptAnchor = /\b(?:from|of)\s+(?:the\s+)?(?:date of\s+)?(?:receipt|service)\b/i.test(
    phrase
  )
  const deadline = resolveNoticeDeadline({
    ...n,
    noticeDate: issueAnchor && !receiptAnchor ? n.noticeDate : null,
    serviceDate: receiptAnchor && !issueAnchor ? n.serviceDate : null,
    isReceiptBased: receiptAnchor,
  })
  n.resolvedDeadline = { status: deadline.status, date: deadline.formattedDate }

  const escalation = evaluateEscalation(n)

  const goldDeadline =
    item.goldLabels.deadlineStatus !== undefined
      ? {
          status: item.goldLabels.deadlineStatus,
          date: item.goldLabels.replyDeadlineDate ?? null,
          conflict: Boolean(item.goldLabels.conflictingDeadlines),
        }
      : LEGACY_DEADLINE_GOLD[item.id] ?? { status: 'uncertain' as const, date: null, conflict: false }

  const extractedIsoDate = toIsoDate(deadline.formattedDate)

  const isTypeMatch = n.noticeType === item.goldLabels.noticeType
  const isTaxMatch = amountMatch(n.taxDemand, item.goldLabels.taxDemand)
  const isInterestMatch = amountMatch(n.interestDemand, item.goldLabels.interestDemand)
  const isPenaltyMatch = amountMatch(n.penaltyDemand, item.goldLabels.penaltyDemand)
  const isOtherMatch = amountMatch(n.otherDemand, item.goldLabels.otherDemand)
  const isTotalMatch = amountMatch(n.totalStatedDemand, item.goldLabels.totalDemand)

  // Missing-vs-zero checks across all 5 financial fields
  const finPairs: Array<[number | null | undefined, number | null | undefined]> = [
    [n.taxDemand, item.goldLabels.taxDemand],
    [n.interestDemand, item.goldLabels.interestDemand],
    [n.penaltyDemand, item.goldLabels.penaltyDemand],
    [n.otherDemand, item.goldLabels.otherDemand],
    [n.totalStatedDemand, item.goldLabels.totalDemand],
  ]
  let mvzMatched = 0
  let mvzTotal = 0
  for (const [ext, gold] of finPairs) {
    if (gold === null || gold === 0) {
      mvzTotal++
      if ((gold === null && (ext === null || ext === undefined)) || (gold === 0 && ext === 0)) {
        mvzMatched++
      }
    }
  }

  const isEscalationMatch = escalation.shouldEscalate === item.goldLabels.shouldEscalateToCA
  const foundInGold = item.goldLabels.sectionsCited.filter(s => n.sectionsCited.includes(s)).length
  const extraCitations = n.sectionsCited.filter(s => !item.goldLabels.sectionsCited.includes(s)).length

  const isDeadlineStatusMatch = deadline.status === goldDeadline.status
  const isExplicitDeadlineMatch =
    goldDeadline.status === 'explicit'
      ? deadline.status === 'explicit' && extractedIsoDate === goldDeadline.date
      : null
  const isDerivedDeadlineMatch =
    goldDeadline.status === 'derived'
      ? deadline.status === 'derived' && extractedIsoDate === goldDeadline.date
      : null
  const isConflictDetected = goldDeadline.conflict ? deadline.status === 'uncertain' : null
  const isFalseConfidentDeadline =
    goldDeadline.status === 'uncertain' && deadline.status !== 'uncertain'

  return {
    id: item.id,
    title: item.title,
    split: item.split ?? 'legacy',
    noticeType: item.goldLabels.noticeType,
    scenarioTags: item.scenarioTags ?? [],
    isTypeMatch,
    isTaxMatch,
    isInterestMatch,
    isPenaltyMatch,
    isOtherMatch,
    isTotalMatch,
    mvzMatched,
    mvzTotal,
    isEscalationMatch,
    predictedEscalate: escalation.shouldEscalate,
    goldEscalate: item.goldLabels.shouldEscalateToCA,
    groundingScore: orch.grounding.groundingScore,
    foundInGold,
    goldSectionsCount: item.goldLabels.sectionsCited.length,
    extractedSectionsCount: n.sectionsCited.length,
    extraCitations,
    extractedDemand: n.totalStatedDemand,
    goldDemand: item.goldLabels.totalDemand,
    extractedDeadlineStatus: deadline.status,
    extractedDeadlineDate: extractedIsoDate,
    goldDeadlineStatus: goldDeadline.status,
    goldDeadlineDate: goldDeadline.date,
    isDeadlineStatusMatch,
    isExplicitDeadlineMatch,
    isDerivedDeadlineMatch,
    isConflictDetected,
    isFalseConfidentDeadline,
  }
}

type EvalRow = Awaited<ReturnType<typeof evaluateItem>>

function summarizeGroup(rows: EvalRow[]) {
  const n = rows.length
  const typeCorrect = rows.filter(r => r.isTypeMatch).length
  const taxCorrect = rows.filter(r => r.isTaxMatch).length
  const interestCorrect = rows.filter(r => r.isInterestMatch).length
  const penaltyCorrect = rows.filter(r => r.isPenaltyMatch).length
  const otherRows = rows.filter(r => r.split !== 'legacy')
  const otherCorrect = otherRows.filter(r => r.isOtherMatch).length
  const totalCorrect = rows.filter(r => r.isTotalMatch).length
  const mvzMatched = rows.reduce((s, r) => s + r.mvzMatched, 0)
  const mvzTotal = rows.reduce((s, r) => s + r.mvzTotal, 0)

  const escCorrect = rows.filter(r => r.isEscalationMatch).length
  const escTP = rows.filter(r => r.predictedEscalate && r.goldEscalate).length
  const escPredPos = rows.filter(r => r.predictedEscalate).length
  const escGoldPos = rows.filter(r => r.goldEscalate).length

  const citeTP = rows.reduce((s, r) => s + r.foundInGold, 0)
  const citeGold = rows.reduce((s, r) => s + r.goldSectionsCount, 0)
  const citePred = rows.reduce((s, r) => s + r.extractedSectionsCount, 0)

  const dlStatusCorrect = rows.filter(r => r.isDeadlineStatusMatch).length
  const explicitRows = rows.filter(r => r.isExplicitDeadlineMatch !== null)
  const explicitCorrect = explicitRows.filter(r => r.isExplicitDeadlineMatch).length
  const derivedRows = rows.filter(r => r.isDerivedDeadlineMatch !== null)
  const derivedCorrect = derivedRows.filter(r => r.isDerivedDeadlineMatch).length
  const conflictRows = rows.filter(r => r.isConflictDetected !== null)
  const conflictDetected = conflictRows.filter(r => r.isConflictDetected).length
  const falseConfidentDeadlines = rows.filter(r => r.isFalseConfidentDeadline).length

  const avgGrounding =
    n === 0 ? null : Math.round((rows.reduce((s, r) => s + r.groundingScore, 0) / n) * 1000) / 10

  return {
    count: n,
    noticeTypeAccuracy: ratio(typeCorrect, n),
    taxAccuracy: ratio(taxCorrect, n),
    interestAccuracy: ratio(interestCorrect, n),
    penaltyAccuracy: ratio(penaltyCorrect, n),
    otherDemandAccuracy: ratio(otherCorrect, otherRows.length),
    totalStatedDemandAccuracy: ratio(totalCorrect, n),
    missingVsZeroAccuracy: ratio(mvzMatched, mvzTotal),
    escalationAccuracy: ratio(escCorrect, n),
    escalationPrecision: ratio(escTP, escPredPos),
    escalationRecall: ratio(escTP, escGoldPos),
    citationPrecision: ratio(citeTP, citePred),
    citationRecall: ratio(citeTP, citeGold),
    averageGroundingScorePct: avgGrounding,
    deadlineStatusAccuracy: ratio(dlStatusCorrect, n),
    explicitDeadlineAccuracy: ratio(explicitCorrect, explicitRows.length),
    derivedDeadlineAccuracy: ratio(derivedCorrect, derivedRows.length),
    conflictingDeadlineDetection: ratio(conflictDetected, conflictRows.length),
    falseConfidentDeadlines,
  }
}

describe('Automated Benchmark Evaluation Suite', () => {
  const datasetPath = path.join(process.cwd(), 'evals', 'dataset', 'synthetic-notices.json')
  const chunksPath = path.join(process.cwd(), 'data', 'kb', 'chunks.json')
  const outputDir = path.join(process.cwd(), 'evals', 'results')
  const latestPath = path.join(outputDir, 'latest-eval.json')
  const baselinePath = path.join(outputDir, 'baseline-eval.json')

  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'))
  const chunks = JSON.parse(fs.readFileSync(chunksPath, 'utf8')) as KbChunk[]
  const orchestrator = new AiOrchestrator({ kbChunks: chunks })

  it('evaluates all synthetic notices across legacy, dev, and held-out splits', async () => {
    const results: EvalRow[] = []
    for (const item of dataset.notices as SyntheticEvalItem[]) {
      results.push(await evaluateItem(item, orchestrator))
    }

    const overall = summarizeGroup(results)
    const legacy = summarizeGroup(results.filter(r => r.split === 'legacy'))
    const dev = summarizeGroup(results.filter(r => r.split === 'dev'))
    const heldout = summarizeGroup(results.filter(r => r.split === 'heldout'))

    const byNoticeType: Record<string, ReturnType<typeof summarizeGroup>> = {}
    for (const nt of Array.from(new Set(results.map(r => r.noticeType)))) {
      byNoticeType[nt] = summarizeGroup(results.filter(r => r.noticeType === nt))
    }

    const byScenario: Record<string, ReturnType<typeof summarizeGroup>> = {}
    const allTags = Array.from(new Set(results.flatMap(r => r.scenarioTags)))
    for (const tag of allTags) {
      byScenario[tag] = summarizeGroup(results.filter(r => r.scenarioTags.includes(tag)))
    }

    // Legacy 4 notices: preserve comparable legacy metrics separately where scoring definitions changed
    const legacyRows = results.filter(r => r.split === 'legacy')
    const legacyCompatDemandCorrect = legacyRows.filter(
      r => Math.abs((r.extractedDemand ?? 0) - (r.goldDemand ?? 0)) <= 1
    ).length
    const legacyCompatDemandPct = Math.round((legacyCompatDemandCorrect / legacyRows.length) * 100)

    const summary = {
      datasetVersion: dataset.schemaVersion,
      totalEvaluated: results.length,
      metrics: {
        // Legacy-compatible top-level summary fields
        noticeTypeAccuracyPct: overall.noticeTypeAccuracy.pct,
        totalDemandAccuracyPct: overall.totalStatedDemandAccuracy.pct,
        escalationDecisionAccuracyPct: overall.escalationAccuracy.pct,
        citationRecallPct: overall.citationRecall.pct,
        averageGroundingScorePct: overall.averageGroundingScorePct,
      },
      legacyComparable: {
        count: legacyRows.length,
        totalDemandWithNullAsZeroPct: legacyCompatDemandPct,
      },
      overall,
      splits: { legacy, dev, heldout },
      byNoticeType,
      byScenario,
      detailedResults: results,
    }

    if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true })
    fs.writeFileSync(latestPath, JSON.stringify(summary, null, 2))
    if (process.env.UPDATE_SNAPSHOTS === 'true') {
      fs.writeFileSync(baselinePath, JSON.stringify(summary, null, 2))
    }

    // Legacy 4 notices must preserve >= 80% accuracy on type, legacy-compat demand, escalation, citation
    expect(legacy.noticeTypeAccuracy.pct).toBeGreaterThanOrEqual(80)
    expect(legacyCompatDemandPct).toBeGreaterThanOrEqual(80)
    expect(legacy.escalationAccuracy.pct).toBeGreaterThanOrEqual(80)
    expect(legacy.citationRecall.pct).toBeGreaterThanOrEqual(80)

    // Overall non-deadline metrics on 104-notice benchmark
    expect(overall.noticeTypeAccuracy.pct).toBeGreaterThanOrEqual(80)
    expect(overall.totalStatedDemandAccuracy.pct).toBeGreaterThanOrEqual(70)
    expect(overall.escalationAccuracy.pct).toBeGreaterThanOrEqual(80)
    expect(overall.citationRecall.pct).toBeGreaterThanOrEqual(80)
  })

  describe('Integration Boundary & Uncertainty Scenarios', () => {
    it('handles notices with missing dates by preserving uncertain deadline state', async () => {
      const rawText = `
        FORM GST ASMT-10
        Discrepancy notice under Section 61.
        Tax Demand: Rs 20,000
        Total: Rs 20,000
      `
      const orch = await orchestrator.extractNoticeFacts(rawText)
      const res = resolveNoticeDeadline({
        noticeDate: orch.notice.noticeDate,
        serviceDate: orch.notice.serviceDate ?? null,
        replyDeadlineDate: orch.notice.replyDeadlineDate,
        replyDaysAllowed: orch.notice.replyDaysAllowed,
        isReceiptBased: orch.notice.isReceiptBased,
      })
      expect(res.status).toBe('uncertain')
      expect(res.formattedDate).toBeNull()
      expect(res.message).toBe('Check the deadline on your notice')
    })

    it('handles conflicting date strings gracefully without crashing', () => {
      const res = resolveNoticeDeadline({
        noticeDate: 'invalid-not-a-date',
        replyDaysAllowed: 30,
      })
      expect(res.status).toBe('uncertain')
      expect(res.deadlineDate).toBeNull()
    })

    it('identifies demand discrepancies when line items do not sum to stated total', () => {
      const totalsCheck = checkTotalsConsistency({
        taxDemand: 100000,
        interestDemand: 10000,
        penaltyDemand: 5000,
        statedTotal: 150000,
      })
      expect(totalsCheck.isConsistent).toBe(false)
      expect(totalsCheck.hasDiscrepancy).toBe(true)
      expect(totalsCheck.discrepancyMessage).toContain('Total mismatch')
    })

    it('triggers CA escalation for demands crossing the ₹5,00,000 triage threshold', () => {
      const notice = {
        noticeType: 'ASMT_10_SCRUTINY' as const,
        noticeTypeDescription: 'Scrutiny of Returns',
        issuingAuthority: null,
        taxpayerGstin: '07TESTU9999R1Z9',
        taxpayerTradeName: null,
        noticeReferenceNumber: null,
        noticeDate: formatDateIST(parseDateIST('2024-11-01')),
        serviceDate: null,
        taxPeriod: null,
        sectionsCited: ['Section 61'],
        rulesCited: [],
        formsCited: ['ASMT-10'],
        taxDemand: 520000,
        interestDemand: 0,
        penaltyDemand: 0,
        otherDemand: 0,
        totalStatedDemand: 520000,
        replyDeadlineDate: null,
        replyDaysAllowed: 30,
        documentsRequested: [],
        statedGrounds: [],
        allegationsOfFraudOrWilfulSuppression: false,
        extractionConfidence: 0.95,
      }
      const escalation = evaluateEscalation(notice)
      expect(escalation.shouldEscalate).toBe(true)
      expect(escalation.reasons.some(r => r.includes('5,00,000'))).toBe(true)
    })
  })
})
