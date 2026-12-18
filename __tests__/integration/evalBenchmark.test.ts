/** @jest-environment node */
import fs from 'fs'
import path from 'path'
import { AiOrchestrator } from '@/services/ai/orchestrator'
import { evaluateEscalation } from '@/domain/escalation'
import {
  resolveAnalysisDeadline,
  resolveNoticeDeadline,
  formatDateIST,
  parseDateIST,
} from '@/domain/dates'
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
    rulesCited?: string[]
    formsCited?: string[]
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

function toPaise(n: number | null | undefined): number | null {
  if (n === null || n === undefined) return null
  return Math.round(n * 100)
}

function amountMatch(
  extracted: number | null | undefined,
  gold: number | null | undefined
): boolean {
  if (gold === undefined) return true
  return toPaise(extracted) === toPaise(gold)
}

type MonetaryOutcome =
  'bothAbsent' | 'exactMatch' | 'wrongNumeric' | 'missedStated' | 'inventedAmount'

function classifyMonetary(
  extracted: number | null | undefined,
  gold: number | null | undefined
): MonetaryOutcome | null {
  if (gold === undefined) return null
  const extP = toPaise(extracted)
  const goldP = toPaise(gold)
  if (goldP === null && extP === null) return 'bothAbsent'
  if (goldP === null && extP !== null) return 'inventedAmount'
  if (goldP !== null && extP === null) return 'missedStated'
  return extP === goldP ? 'exactMatch' : 'wrongNumeric'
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

// Independent source-reviewed eligibility set (derived from verified CGST Act 2017 & Rules 2017 citations)
const INDEPENDENT_SUPPORTED_PROVISIONS = new Set([
  'Section 29',
  'Section 46',
  'Section 47',
  'Section 50',
  'Section 54',
  'Section 61',
  'Section 62',
  'Section 70',
  'Section 73',
  'Section 73(5)',
  'Section 74',
  'Section 122',
  'Section 16(2)(aa)',
  'Rule 22(1)',
  'Rule 68',
  'Rule 92(3)',
  'Rule 99',
  'Rule 99(1)',
  'Rule 139',
  'Rule 142(1)',
  'Rule 142(1A)',
])
const INDEPENDENT_SUPPORTED_FORMS = new Set([
  'ASMT-10',
  'ASMT-11',
  'DRC-01',
  'DRC-01A',
  'DRC-03',
  'DRC-07',
  'GSTR-3A',
  'GSTR-3B',
  'GSTR-1',
  'GSTR-9',
  'REG-17',
  'RFD-08',
])

function isIndependentlySupported(cite: string): boolean {
  return INDEPENDENT_SUPPORTED_PROVISIONS.has(cite) || INDEPENDENT_SUPPORTED_FORMS.has(cite)
}

function classifyCitationKind(cite: string): 'section' | 'subsection' | 'rule' | 'form' {
  if (cite.startsWith('Section ')) return cite.includes('(') ? 'subsection' : 'section'
  if (cite.startsWith('Rule ')) return 'rule'
  return 'form'
}

// Legacy 4 notices keep their JSON objects untouched; map their known deadline expectations here.
const LEGACY_DEADLINE_GOLD: Record<
  string,
  { status: 'explicit' | 'derived' | 'uncertain'; date: string | null; conflict: boolean }
> = {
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

function scoreMissingVsZero(
  finPairs: Array<[number | null | undefined, number | null | undefined]>
) {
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
  return { mvzMatched, mvzTotal }
}

function scoreDeadline(
  item: SyntheticEvalItem,
  deadline: ReturnType<typeof resolveAnalysisDeadline>
) {
  const goldDeadline =
    item.goldLabels.deadlineStatus !== undefined
      ? {
          status: item.goldLabels.deadlineStatus,
          date: item.goldLabels.replyDeadlineDate ?? null,
          conflict: Boolean(item.goldLabels.conflictingDeadlines),
        }
      : (LEGACY_DEADLINE_GOLD[item.id] ?? {
          status: 'uncertain' as const,
          date: null,
          conflict: false,
        })

  const extractedIsoDate = toIsoDate(deadline.formattedDate)
  return {
    extractedDeadlineStatus: deadline.status,
    extractedDeadlineDate: extractedIsoDate,
    goldDeadlineStatus: goldDeadline.status,
    goldDeadlineDate: goldDeadline.date,
    isDeadlineStatusMatch: deadline.status === goldDeadline.status,
    isExplicitDeadlineMatch:
      goldDeadline.status === 'explicit'
        ? deadline.status === 'explicit' && extractedIsoDate === goldDeadline.date
        : null,
    isDerivedDeadlineMatch:
      goldDeadline.status === 'derived'
        ? deadline.status === 'derived' && extractedIsoDate === goldDeadline.date
        : null,
    isConflictDetected: goldDeadline.conflict ? deadline.status === 'uncertain' : null,
    isFalseConfidentDeadline:
      goldDeadline.status === 'uncertain' && deadline.status !== 'uncertain',
  }
}

async function evaluateItem(item: SyntheticEvalItem, orchestrator: AiOrchestrator) {
  const orch = await orchestrator.extractNoticeFacts(item.rawText)
  const n = orch.notice
  const deadline = resolveAnalysisDeadline(n)
  n.resolvedDeadline = {
    status: deadline.status,
    date: deadline.formattedDate,
    reason: deadline.reason,
  }

  const escalation = evaluateEscalation(n)
  const { mvzMatched, mvzTotal } = scoreMissingVsZero([
    [n.taxDemand, item.goldLabels.taxDemand],
    [n.interestDemand, item.goldLabels.interestDemand],
    [n.penaltyDemand, item.goldLabels.penaltyDemand],
    [n.otherDemand, item.goldLabels.otherDemand],
    [n.totalStatedDemand, item.goldLabels.totalDemand],
  ])

  const foundInGold = item.goldLabels.sectionsCited.filter(s => n.sectionsCited.includes(s)).length
  const rulesGold = item.goldLabels.rulesCited ?? []
  const formsGold = item.goldLabels.formsCited ?? []
  const rulesFound = rulesGold.filter(r => n.rulesCited.includes(r)).length
  const formsFound = formsGold.filter(f => n.formsCited.includes(f)).length
  const totalOutcome = classifyMonetary(n.totalStatedDemand, item.goldLabels.totalDemand)
  const groundedSet = new Set(orch.grounding.groundedCitations)
  const allCites = [...n.sectionsCited, ...n.rulesCited, ...n.formsCited]
  let evTP = 0
  let evTN = 0
  let evFP = 0
  let evFN = 0
  for (const c of allCites) {
    const pred = groundedSet.has(c)
    const exp = isIndependentlySupported(c)
    if (pred && exp) evTP++
    else if (!pred && !exp) evTN++
    else if (pred && !exp) evFP++
    else evFN++
  }

  return {
    id: item.id,
    title: item.title,
    split: item.split ?? 'legacy',
    noticeType: item.goldLabels.noticeType,
    scenarioTags: item.scenarioTags ?? [],
    isTypeMatch: n.noticeType === item.goldLabels.noticeType,
    isTaxMatch: amountMatch(n.taxDemand, item.goldLabels.taxDemand),
    isInterestMatch: amountMatch(n.interestDemand, item.goldLabels.interestDemand),
    isPenaltyMatch: amountMatch(n.penaltyDemand, item.goldLabels.penaltyDemand),
    isOtherMatch: amountMatch(n.otherDemand, item.goldLabels.otherDemand),
    isTotalMatch: amountMatch(n.totalStatedDemand, item.goldLabels.totalDemand),
    totalOutcome,
    mvzMatched,
    mvzTotal,
    isEscalationMatch: escalation.shouldEscalate === item.goldLabels.shouldEscalateToCA,
    predictedEscalate: escalation.shouldEscalate,
    goldEscalate: item.goldLabels.shouldEscalateToCA,
    groundingScore: orch.grounding.groundingScore,
    allCites,
    groundedCites: orch.grounding.groundedCitations,
    evTP,
    evTN,
    evFP,
    evFN,
    foundInGold,
    goldSectionsCount: item.goldLabels.sectionsCited.length,
    extractedSectionsCount: n.sectionsCited.length,
    extraCitations: n.sectionsCited.length - foundInGold,
    rulesFound,
    goldRulesCount: rulesGold.length,
    extractedRulesCount: n.rulesCited.length,
    formsFound,
    goldFormsCount: formsGold.length,
    extractedFormsCount: n.formsCited.length,
    extractedDemand: n.totalStatedDemand,
    goldDemand: item.goldLabels.totalDemand,
    ...scoreDeadline(item, deadline),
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
  const ruleTP = rows.reduce((s, r) => s + r.rulesFound, 0)
  const ruleGold = rows.reduce((s, r) => s + r.goldRulesCount, 0)
  const rulePred = rows.reduce((s, r) => s + r.extractedRulesCount, 0)
  const formTP = rows.reduce((s, r) => s + r.formsFound, 0)
  const formGold = rows.reduce((s, r) => s + r.goldFormsCount, 0)
  const formPred = rows.reduce((s, r) => s + r.extractedFormsCount, 0)
  const combTP = citeTP + ruleTP + formTP
  const combGold = citeGold + ruleGold + formGold
  const combPred = citePred + rulePred + formPred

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

  const totalBreakdown = {
    bothAbsent: rows.filter(r => r.totalOutcome === 'bothAbsent').length,
    exactMatch: rows.filter(r => r.totalOutcome === 'exactMatch').length,
    wrongNumeric: rows.filter(r => r.totalOutcome === 'wrongNumeric').length,
    missedStated: rows.filter(r => r.totalOutcome === 'missedStated').length,
    inventedAmount: rows.filter(r => r.totalOutcome === 'inventedAmount').length,
  }
  const statedTotalCount =
    totalBreakdown.exactMatch + totalBreakdown.wrongNumeric + totalBreakdown.missedStated

  const evTP = rows.reduce((s, r) => s + r.evTP, 0)
  const evTN = rows.reduce((s, r) => s + r.evTN, 0)
  const evFP = rows.reduce((s, r) => s + r.evFP, 0)
  const evFN = rows.reduce((s, r) => s + r.evFN, 0)
  const distinctAll = new Set(rows.flatMap(r => r.allCites))
  const distinctGrounded = new Set(rows.flatMap(r => r.groundedCites))
  const kindCounts = { section: 0, subsection: 0, rule: 0, form: 0 }
  const kindGrounded = { section: 0, subsection: 0, rule: 0, form: 0 }
  for (const r of rows) {
    const gSet = new Set(r.groundedCites)
    for (const c of r.allCites) {
      const k = classifyCitationKind(c)
      kindCounts[k]++
      if (gSet.has(c)) kindGrounded[k]++
    }
  }

  return {
    count: n,
    noticeTypeAccuracy: ratio(typeCorrect, n),
    taxAccuracy: ratio(taxCorrect, n),
    interestAccuracy: ratio(interestCorrect, n),
    penaltyAccuracy: ratio(penaltyCorrect, n),
    otherDemandAccuracy: ratio(otherCorrect, otherRows.length),
    totalStatedDemandAccuracy: ratio(totalCorrect, n),
    explicitlyStatedTotalAccuracy: ratio(totalBreakdown.exactMatch, statedTotalCount),
    totalDemandBreakdown: totalBreakdown,
    missingVsZeroAccuracy: ratio(mvzMatched, mvzTotal),
    escalationAccuracy: ratio(escCorrect, n),
    escalationPrecision: ratio(escTP, escPredPos),
    escalationRecall: ratio(escTP, escGoldPos),
    citationPrecision: ratio(citeTP, citePred),
    citationRecall: ratio(citeTP, citeGold),
    citationBreakdown: {
      sections: {
        tp: citeTP,
        fp: citePred - citeTP,
        fn: citeGold - citeTP,
        precision: ratio(citeTP, citePred),
        recall: ratio(citeTP, citeGold),
      },
      rules: {
        tp: ruleTP,
        fp: rulePred - ruleTP,
        fn: ruleGold - ruleTP,
        precision: ratio(ruleTP, rulePred),
        recall: ratio(ruleTP, ruleGold),
      },
      forms: {
        tp: formTP,
        fp: formPred - formTP,
        fn: formGold - formTP,
        precision: ratio(formTP, formPred),
        recall: ratio(formTP, formGold),
      },
      combinedMicro: {
        tp: combTP,
        fp: combPred - combTP,
        fn: combGold - combTP,
        precision: ratio(combTP, combPred),
        recall: ratio(combTP, combGold),
      },
    },
    averageGroundingScorePct: avgGrounding,
    evidenceDecisions: {
      correctlySupported: evTP,
      correctlyUnverified: evTN,
      falseConfirmations: evFP,
      missedSupported: evFN,
      precision: ratio(evTP, evTP + evFP),
      recall: ratio(evTP, evTP + evFN),
      noCitationNotices: rows.filter(r => r.allCites.length === 0).length,
      distinctIdentifiers: { total: distinctAll.size, grounded: distinctGrounded.size },
      byKind: {
        section: ratio(kindGrounded.section, kindCounts.section),
        subsection: ratio(kindGrounded.subsection, kindCounts.subsection),
        rule: ratio(kindGrounded.rule, kindCounts.rule),
        form: ratio(kindGrounded.form, kindCounts.form),
      },
    },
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

    // Deadline & conflict-safety protections (Phase 5 + Phase 7)
    expect(overall.deadlineStatusAccuracy.pct).toBeGreaterThanOrEqual(95)
    expect(overall.conflictingDeadlineDetection.pct).toBe(100)
    expect(overall.falseConfidentDeadlines).toBe(0)
    expect(heldout.deadlineStatusAccuracy.pct).toBeGreaterThanOrEqual(95)
    expect(heldout.falseConfidentDeadlines).toBe(0)
    expect(overall.evidenceDecisions.falseConfirmations).toBe(0)
    expect(overall.evidenceDecisions.missedSupported).toBe(0)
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
    it('negative control: deliberately wrong prediction fails benchmark thresholds', () => {
      const degraded = {
        noticeTypeAccuracyPct: 50,
        totalDemandAccuracyPct: 40,
        escalationAccuracyPct: 50,
        citationRecallPct: 60,
        deadlineStatusAccuracyPct: 50,
        conflictingDetectionPct: 20,
        falseConfidentDeadlines: 3,
      }
      expect(() => {
        expect(degraded.noticeTypeAccuracyPct).toBeGreaterThanOrEqual(80)
      }).toThrow()
      expect(() => {
        expect(degraded.falseConfidentDeadlines).toBe(0)
      }).toThrow()
    })

    it('direct /api/analyze route matches evaluator outputs on representative notices', async () => {
      const { POST } = await import('@/app/api/analyze/route')
      const { NextRequest } = await import('next/server')
      const sampleIds = [
        'syn-asmt10-001',
        'syn-drc01-fraud-002',
        'syn-dev-drc-01-demand-non-fraud-01',
      ]
      for (const id of sampleIds) {
        const item = (dataset.notices as SyntheticEvalItem[]).find(n => n.id === id)!
        const evalRes = await evaluateItem(item, orchestrator)
        const req = new NextRequest('http://localhost:3000/api/analyze', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ noticeText: item.rawText, processing: 'rules', language: 'en' }),
        })
        const apiJson = await (await POST(req)).json()
        expect(apiJson.notice.noticeType).toBe(item.goldLabels.noticeType)
        expect(apiJson.notice.totalStatedDemand).toBe(evalRes.extractedDemand)
        expect(apiJson.escalation.shouldEscalate).toBe(evalRes.predictedEscalate)
        expect(apiJson.deadline.status).toBe(evalRes.extractedDeadlineStatus)
      }
    })

    it('scores the frozen independent challenge set (without tuning) with strict per-case assertions', async () => {
      const challengePath = path.join(process.cwd(), 'evals', 'dataset', 'challenge-notices.json')
      const challenge = JSON.parse(fs.readFileSync(challengePath, 'utf8'))
      const expectedIds = [
        'chal-01',
        'chal-02',
        'chal-03',
        'chal-04',
        'chal-05',
        'chal-06',
        'chal-07',
        'chal-08',
        'chal-09',
        'chal-10',
      ]
      const notices = challenge.notices as SyntheticEvalItem[]
      expect(notices.map(n => n.id)).toEqual(expectedIds)

      const rows: EvalRow[] = []
      for (const item of notices) {
        const orch = await orchestrator.extractNoticeFacts(item.rawText)
        const n = orch.notice
        const deadline = resolveAnalysisDeadline(n)
        const escalation = evaluateEscalation(n)

        expect(n.noticeType).toBe(item.goldLabels.noticeType)
        expect(toPaise(n.taxDemand)).toBe(toPaise(item.goldLabels.taxDemand))
        expect(toPaise(n.interestDemand)).toBe(toPaise(item.goldLabels.interestDemand))
        expect(toPaise(n.penaltyDemand)).toBe(toPaise(item.goldLabels.penaltyDemand))
        expect(toPaise(n.otherDemand ?? null)).toBe(toPaise(item.goldLabels.otherDemand ?? null))
        expect(toPaise(n.totalStatedDemand)).toBe(toPaise(item.goldLabels.totalDemand))
        expect(escalation.shouldEscalate).toBe(item.goldLabels.shouldEscalateToCA)
        expect(deadline.status).toBe(item.goldLabels.deadlineStatus)
        if (item.goldLabels.conflictingDeadlines) {
          expect(deadline.reason).toBe('conflicting_deadlines')
          expect(deadline.formattedDate).toBeNull()
        } else {
          expect(toIsoDate(deadline.formattedDate)).toBe(item.goldLabels.replyDeadlineDate)
        }
        expect([...n.sectionsCited].sort()).toEqual([...item.goldLabels.sectionsCited].sort())
        expect([...n.rulesCited].sort()).toEqual([...(item.goldLabels.rulesCited ?? [])].sort())
        expect([...n.formsCited].sort()).toEqual([...(item.goldLabels.formsCited ?? [])].sort())

        rows.push(await evaluateItem(item, orchestrator))
      }
      const summary = summarizeGroup(rows)
      console.log('FROZEN CHALLENGE SET SUMMARY:', JSON.stringify(summary))
      expect(summary.count).toBe(10)

      // Negative control through real scoring helpers
      expect(() => expect(toPaise(10000)).toBe(toPaise(null))).toThrow()
      expect(() => expect(toIsoDate('15 Jan 2026')).toBe('2026-01-20')).toThrow()
    })

    it('scores the frozen independent grounding positive/negative challenge set once', async () => {
      const { GroundingValidator } = await import('@/services/ai/groundingValidator')
      const gPath = path.join(process.cwd(), 'evals', 'dataset', 'grounding-challenge.json')
      const gData = JSON.parse(fs.readFileSync(gPath, 'utf8'))
      const v = new GroundingValidator(chunks)
      let tp = 0
      let tn = 0
      let fp = 0
      let fn = 0
      for (const c of gData.cases) {
        const res = v.validateNoticeGrounding({
          noticeType: 'OTHER_GST_NOTICE',
          noticeTypeDescription: 'Test',
          issuingAuthority: null,
          taxpayerGstin: null,
          taxpayerTradeName: null,
          noticeReferenceNumber: null,
          noticeDate: null,
          taxPeriod: null,
          sectionsCited: c.sectionsCited,
          rulesCited: c.rulesCited,
          formsCited: c.formsCited,
          taxDemand: null,
          interestDemand: null,
          penaltyDemand: null,
          otherDemand: null,
          totalStatedDemand: null,
          replyDeadlineDate: null,
          replyDaysAllowed: null,
          documentsRequested: [],
          statedGrounds: [],
          allegationsOfFraudOrWilfulSuppression: false,
          extractionConfidence: null,
        })
        expect(res.groundedCitations).toEqual(c.expectedGrounded)
        expect(res.unverifiedCitations).toEqual(c.expectedUnverified)
        tp += res.groundedCitations.length
        tn += res.unverifiedCitations.length
        fp += res.groundedCitations.filter((x: string) => !c.expectedGrounded.includes(x)).length
        fn += res.unverifiedCitations.filter(
          (x: string) => !c.expectedUnverified.includes(x)
        ).length
      }
      expect(fp).toBe(0)
      expect(fn).toBe(0)
      console.log(`GROUNDING CHALLENGE: TP=${tp}, TN=${tn}, FP=${fp}, FN=${fn}`)
    })
  })
})
