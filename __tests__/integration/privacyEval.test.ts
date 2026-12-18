/** @jest-environment node */
/*
 * Measures automatic detection on labelled synthetic notices, separately from results
 * after manual correction. `npm run eval:privacy` rewrites the committed report.
 */
import fs from 'fs'
import path from 'path'
import { buildMask, NO_CHOICES } from '@/features/privacy/mask'
import { MaskSpan } from '@/features/privacy/types'
import { resolveAnalysisDeadline } from '@/domain/dates'
import { extractWithRules } from '@/services/extract/ruleBasedExtract'
import dataset from '../../evals/privacy/synthetic-privacy.json'
import expanded from '../../evals/privacy/expanded-privacy.json'
import benchmark from '../../evals/dataset/synthetic-notices.json'

interface Label {
  category: string
  value: string
  start: number
  end: number
}

interface PrivacyNoticeItem {
  id: string
  split?: string
  markedText: string
}

function parse(marked: string) {
  const labels: Label[] = []
  let text = ''
  let cursor = 0
  for (const m of marked.matchAll(/\[\[([A-Z]+):([\s\S]*?)\]\]/g)) {
    text += marked.slice(cursor, m.index)
    const [, category = '', value = ''] = m
    labels.push({ category, value, start: text.length, end: text.length + value.length })
    text += value
    cursor = m.index + m[0].length
  }
  return { text: text + marked.slice(cursor), labels }
}

/** True when every letter and digit of the labelled range sits inside a hidden span. */
function covered(text: string, label: Label, spans: MaskSpan[]) {
  for (let i = label.start; i < label.end; i++) {
    if (!/[\p{L}\p{N}]/u.test(text.charAt(i))) continue
    if (!spans.some(s => s.masked && s.start <= i && i < s.end)) return false
  }
  return true
}

const within = (span: MaskSpan, labels: Label[]) =>
  labels.some(l => span.start < l.end && span.end > l.start) &&
  Array.from({ length: span.end - span.start }, (_, i) => span.start + i).every(
    i =>
      !/[\p{L}\p{N}]/u.test(span.value.charAt(i - span.start)) ||
      labels.some(l => l.start <= i && i < l.end)
  )

const pct = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 1000) / 10)

function evaluateSet(items: readonly PrivacyNoticeItem[]) {
  const byCategory: Record<string, { labelled: number; detected: number; incorrect: number }> = {}
  const missed: Array<{ notice: string; category: string; value: string }> = []
  const incorrect: Array<{ notice: string; category: string; value: string }> = []
  let suggestions = 0
  let remainingAfterManual = 0
  let remainingInOutboundText = 0

  for (const item of items) {
    const { text, labels } = parse(item.markedText)
    const auto = buildMask(text)
    suggestions += auto.spans.length
    for (const span of auto.spans.filter(s => !within(s, labels))) {
      incorrect.push({ notice: item.id, category: span.category, value: span.value })
      const row = (byCategory[span.category] ??= { labelled: 0, detected: 0, incorrect: 0 })
      row.incorrect++
    }
    const phrases: string[] = []
    for (const label of labels) {
      const row = (byCategory[label.category] ??= { labelled: 0, detected: 0, incorrect: 0 })
      row.labelled++
      if (covered(text, label, auto.spans)) {
        row.detected++
        // Verify actual outbound maskedText does not leak the raw identifier
        if (label.value.length >= 5 && auto.maskedText.includes(label.value)) {
          remainingInOutboundText++
        }
      } else {
        missed.push({ notice: item.id, category: label.category, value: label.value })
        phrases.push(label.value)
        remainingInOutboundText++
      }
    }
    const corrected = buildMask(text, { ...NO_CHOICES, phrases })
    remainingAfterManual += labels.filter(l => !covered(text, l, corrected.spans)).length
  }

  const rows = Object.values(byCategory)
  const labelled = rows.reduce((n, r) => n + r.labelled, 0)
  const detected = rows.reduce((n, r) => n + r.detected, 0)
  return {
    notices: items.length,
    labelledIdentifiers: labelled,
    automatic: {
      suggestions,
      correctSuggestions: suggestions - incorrect.length,
      precisionPct: pct(suggestions - incorrect.length, suggestions),
      detected,
      recallPct: pct(detected, labelled),
      labelledRemainingInOutbound: remainingInOutboundText,
      byCategory,
      missed,
      incorrectSuggestions: incorrect,
    },
    afterManualCorrection: {
      method: 'Each missed value was added as a "hide these words" phrase.',
      labelledRemainingInOutbound: remainingAfterManual,
    },
  }
}

/** The facts the app computes locally, which masking must not change. */
function facts(text: string) {
  const r = extractWithRules(text)
  const deadline = resolveAnalysisDeadline({
    noticeDate: r.issueDate,
    serviceDate: r.detectedServiceDate,
    replyDeadlineDate: r.detectedExplicitDeadline,
    replyDaysAllowed: r.replyDaysAllowed,
    deadlinePhrase: r.deadlinePhrase,
    isReceiptBased: r.isReceiptBased,
    hasConflictingDeadlines: r.hasConflictingDeadlines,
    hasInvalidDeadlineDate: r.hasInvalidDeadlineDate,
  })
  return {
    detectedNoticeType: r.detectedNoticeType,
    detectedSections: r.detectedSections,
    detectedRules: r.detectedRules,
    detectedForms: r.detectedForms,
    detectedTaxAmount: r.detectedTaxAmount,
    detectedInterestAmount: r.detectedInterestAmount,
    detectedPenaltyAmount: r.detectedPenaltyAmount,
    detectedOtherAmount: r.detectedOtherAmount,
    detectedTotalAmount: r.detectedTotalAmount,
    replyDaysAllowed: r.replyDaysAllowed,
    isReceiptBased: r.isReceiptBased,
    hasFraudAllegations: r.hasFraudAllegations,
    deadlineStatus: deadline.status,
    deadlineDate: deadline.formattedDate,
  }
}

function extractionImpact() {
  const items = [
    ...benchmark.notices.map(n => ({ id: n.id, text: n.rawText })),
    ...dataset.notices.map(n => ({ id: n.id, text: parse(n.markedText).text })),
    ...expanded.notices.map(n => ({ id: n.id, text: parse(n.markedText).text })),
  ]
  const changed = items.flatMap(({ id, text }) => {
    const before: Record<string, unknown> = facts(text)
    const after: Record<string, unknown> = facts(buildMask(text).maskedText)
    return Object.keys(before)
      .filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
      .map(field => ({ notice: id, field, before: before[field], after: after[field] }))
  })
  return {
    benchmarkNotices: benchmark.notices.length,
    privacyNotices: dataset.notices.length,
    expandedPrivacyNotices: expanded.notices.length,
    changed,
  }
}

const REPORT = path.join(process.cwd(), 'evals', 'results', 'privacy-eval.json')

describe('synthetic privacy evaluation', () => {
  const originalEval = evaluateSet(dataset.notices)
  const expandedAll = evaluateSet(expanded.notices)
  const expandedDev = evaluateSet(expanded.notices.filter(n => n.split === 'dev'))
  const expandedHeldout = evaluateSet(expanded.notices.filter(n => n.split === 'heldout'))
  const impact = extractionImpact()

  const report = {
    automaticAndManual: originalEval,
    expanded: {
      overall: expandedAll,
      dev: expandedDev,
      heldout: expandedHeldout,
    },
    extractionImpact: impact,
  }

  it('matches the committed report and achieves 76/76 on original benchmark', () => {
    if (process.env['PRIVACY_EVAL_WRITE'] === '1') {
      fs.writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`)
    }
    expect(originalEval.automatic.detected).toBe(76)
    expect(originalEval.automatic.precisionPct).toBe(100)
    expect(originalEval.automatic.recallPct).toBe(100)
    expect(originalEval.afterManualCorrection.labelledRemainingInOutbound).toBe(0)
    expect(JSON.parse(fs.readFileSync(REPORT, 'utf8'))).toEqual(JSON.parse(JSON.stringify(report)))
  })

  it('achieves >= 98% recall and >= 99% precision on expanded privacy benchmark (dev & heldout)', () => {
    const normalized = expanded.notices.map(n =>
      parse(n.markedText).text.replace(/\s+/g, ' ').trim()
    )
    expect(new Set(normalized).size).toBe(expanded.notices.length)
    expect(expandedAll.notices).toBeGreaterThanOrEqual(50)
    expect(expandedAll.labelledIdentifiers).toBeGreaterThanOrEqual(200)
    expect(expandedAll.automatic.recallPct).toBeGreaterThanOrEqual(98)
    expect(expandedAll.automatic.precisionPct).toBeGreaterThanOrEqual(99)
    expect(expandedHeldout.automatic.recallPct).toBeGreaterThanOrEqual(98)
    expect(expandedHeldout.automatic.precisionPct).toBeGreaterThanOrEqual(99)
    expect(expandedAll.afterManualCorrection.labelledRemainingInOutbound).toBe(0)
  })

  it('preserves extracted business facts across benchmark and privacy notices', () => {
    expect(impact.changed).toEqual([])
  })
})
