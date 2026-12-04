import { ExtractedNotice } from '@/schemas/notice'
import { resolveNoticeDeadline } from './dates'
import type {
  DeadlineSnapshot,
  ExportAmountRow,
  ExportAnalysisInput,
  ExportSummaryData,
  PersonalDetailsReview,
} from './exportTypes'

export {
  buildDefaultEditableDraft,
  buildDocumentChecklist,
  buildQuestionsForCa,
} from './exportPrep'
export type {
  ChecklistItem,
  DeadlineSnapshot,
  ExportAnalysisInput,
  ExportAmountRow,
  ExportCitation,
  ExportSummaryData,
  PersonalDetailsReview,
} from './exportTypes'

const AMOUNT_FIELD_LABELS: Record<string, string> = {
  taxDemand: 'Tax Demand',
  interestDemand: 'Interest stated in notice',
  penaltyDemand: 'Penalty stated in notice',
  otherDemand: 'Other Late Fee / Fees',
  totalStatedDemand: 'Total Stated Demand',
}

export function formatInr(amount: number | null): string {
  return amount === null ? 'Not established' : `₹${amount.toLocaleString('en-IN')}`
}

export function createInitialPersonalDetails(notice: ExtractedNotice): PersonalDetailsReview {
  return {
    taxpayerTradeName: notice.taxpayerTradeName ?? '',
    taxpayerGstin: notice.taxpayerGstin ?? '',
    noticeReferenceNumber: notice.noticeReferenceNumber ?? '',
    issuingAuthority: notice.issuingAuthority ?? '',
    noticeDate: notice.noticeDate ?? '',
    serviceDate: notice.serviceDate ?? '',
    taxPeriod: notice.taxPeriod ?? '',
    maskSensitiveFields: false,
  }
}

export function maskGstin(gstin: string): string {
  const trimmed = gstin.trim()
  if (!trimmed) return ''
  if (trimmed.length < 6) return '[MASKED GSTIN]'
  return `${trimmed.slice(0, 2)}${'*'.repeat(trimmed.length - 4)}${trimmed.slice(-2)}`
}

export function applyPersonalDetailsMask(details: PersonalDetailsReview): PersonalDetailsReview {
  if (!details.maskSensitiveFields) return details
  return {
    ...details,
    taxpayerTradeName: details.taxpayerTradeName.trim() ? '[REDACTED TAXPAYER]' : '',
    taxpayerGstin: maskGstin(details.taxpayerGstin),
    noticeReferenceNumber: details.noticeReferenceNumber.trim() ? '[REDACTED REF]' : '',
  }
}

export function redactTextWithPersonalDetails(
  text: string,
  rawDetails: PersonalDetailsReview
): string {
  if (!rawDetails.maskSensitiveFields || !text) return text
  const pairs: Array<[string, string]> = [
    [rawDetails.taxpayerGstin.trim(), maskGstin(rawDetails.taxpayerGstin)],
    [rawDetails.taxpayerTradeName.trim(), '[REDACTED TAXPAYER]'],
    [rawDetails.noticeReferenceNumber.trim(), '[REDACTED REF]'],
  ]
  let output = text
  for (const [original, replacement] of pairs) {
    if (original.length >= 4 && replacement) {
      output = output.split(original).join(replacement)
    }
  }
  return output
}

export function resolveReviewedDeadline(
  notice: ExtractedNotice,
  personalDetails: PersonalDetailsReview,
  originalDeadline: DeadlineSnapshot
): DeadlineSnapshot & { status: 'explicit' | 'derived' | 'uncertain' } {
  const origService = (notice.serviceDate ?? '').trim()
  const origNotice = (notice.noticeDate ?? '').trim()
  const editedService = personalDetails.serviceDate.trim()
  const editedNotice = personalDetails.noticeDate.trim()

  if (editedService === origService && editedNotice === origNotice) {
    const status =
      originalDeadline.status ?? (originalDeadline.formattedDate ? 'explicit' : 'uncertain')
    return { ...originalDeadline, status }
  }

  const resolved = resolveNoticeDeadline({
    ...notice,
    noticeDate: editedNotice || null,
    serviceDate: editedService || null,
  })
  return {
    status: resolved.status,
    formattedDate: resolved.formattedDate,
    remainingDays: resolved.remainingDays,
    isExpired: resolved.isExpired,
    message: resolved.message,
  }
}

function buildDeadlineSummaryLabel(
  deadline: DeadlineSnapshot & { status: 'explicit' | 'derived' | 'uncertain' }
): string {
  if (deadline.status === 'uncertain' || !deadline.formattedDate) {
    return 'Uncertain — check the original notice'
  }
  const prefix = deadline.status === 'derived' ? 'Calculated: ' : 'Stated: '
  if (deadline.isExpired) return `${prefix}Response Expired (${deadline.formattedDate})`
  if (typeof deadline.remainingDays === 'number') {
    return `${prefix}${deadline.remainingDays} Days Left (${deadline.formattedDate})`
  }
  return `${prefix}${deadline.formattedDate}`
}

export function buildDeadlineUncertainties(
  notice: ExtractedNotice,
  personalDetails: PersonalDetailsReview,
  deadline: DeadlineSnapshot & { status: 'explicit' | 'derived' | 'uncertain' }
): string[] {
  const notes: string[] = []
  if (deadline.status === 'uncertain' || !deadline.formattedDate) {
    const missingReceipt = notice.isReceiptBased && !personalDetails.serviceDate.trim()
    notes.push(
      missingReceipt
        ? `Reply window (${notice.replyDaysAllowed ?? 'unspecified'} days) runs from the date of receipt/service, which is not recorded on the notice. Do not assume a deadline from the notice issue date; verify the actual portal/postal receipt date.`
        : 'Reply deadline could not be established with certainty from the extracted dates. Verify the due date directly on the original notice and GST portal.'
    )
  } else if (deadline.status === 'derived') {
    const anchor = personalDetails.serviceDate.trim() ? 'date of receipt/service' : 'notice date'
    notes.push(
      `Deadline is calculated from the ${anchor} plus ${notice.replyDaysAllowed ?? '?'} days, rather than an explicit due date printed on the notice. Confirm portal cut-off and public holidays.`
    )
  }
  if (notice.deadlinePhrase) notes.push(`Extracted deadline wording: "${notice.deadlinePhrase}".`)
  if (deadline.isExpired && deadline.formattedDate) {
    notes.push(
      `The resolved deadline (${deadline.formattedDate}) appears to have passed; check immediately with a CA regarding condonation or adjournment.`
    )
  }
  return notes
}

function buildAmountRows(notice: ExtractedNotice): ExportAmountRow[] {
  const entries: Array<[keyof typeof AMOUNT_FIELD_LABELS, number | null]> = [
    ['taxDemand', notice.taxDemand],
    ['interestDemand', notice.interestDemand],
    ['penaltyDemand', notice.penaltyDemand],
    ['otherDemand', notice.otherDemand],
    ['totalStatedDemand', notice.totalStatedDemand],
  ]
  return entries.map(([key, amount]) => ({
    label: AMOUNT_FIELD_LABELS[key] ?? String(key),
    amount,
    formatted: formatInr(amount),
    status: notice.amountSources?.[key]?.status ?? (amount === null ? 'absent' : 'stated'),
  }))
}

function buildAmountUncertainties(notice: ExtractedNotice): string[] {
  const notes: string[] = []
  for (const [key, source] of Object.entries(notice.amountSources ?? {})) {
    const label = AMOUNT_FIELD_LABELS[key] ?? key
    if (source.status === 'uncertain') {
      notes.push(
        `${label} is unclear in the notice text${source.phrase ? ` (excerpt: "${source.phrase}")` : ''}.`
      )
    }
  }
  notes.push(
    'Independent statutory interest and late-fee estimates are unavailable; verify all figures against the original notice.'
  )
  return notes
}

function getFraudStatusLabel(notice: ExtractedNotice): string {
  if (notice.fraudStatus === 'alleged' || notice.allegationsOfFraudOrWilfulSuppression) {
    return 'Alleged (Section 74 / suppression indicators)'
  }
  if (notice.fraudStatus === 'denied') return 'Denied / Not alleged'
  return 'Not established'
}

export function buildExportSummaryData(
  params: Parameters<typeof buildExportSummaryInternal>[0]
): ExportSummaryData {
  return buildExportSummaryInternal(params)
}

function buildExportSummaryInternal(params: {
  analysis: ExportAnalysisInput
  personalDetails: PersonalDetailsReview
  checklist: ExportSummaryData['documentChecklist']
  questionsForCa: string[]
  draftReplyText: string
  generatedAtIso?: string
}): ExportSummaryData {
  const { analysis, personalDetails, checklist, questionsForCa, draftReplyText } = params
  const { notice, totals, escalation, citations, orchestration } = analysis
  const resolvedDeadline = resolveReviewedDeadline(notice, personalDetails, analysis.deadline)

  return {
    generatedAtIso: params.generatedAtIso ?? new Date().toISOString().slice(0, 10),
    personalDetails: applyPersonalDetailsMask(personalDetails),
    noticeDetails: {
      noticeType: notice.noticeType,
      noticeTypeDescription: notice.noticeTypeDescription,
      processingProvider: orchestration?.providerUsed ?? 'Rules',
      fraudStatusLabel: getFraudStatusLabel(notice),
      statedGrounds: notice.statedGrounds,
      discrepancyFlags: orchestration?.discrepancyFlags.map(f => f.message) ?? [],
    },
    statedAmounts: {
      rows: buildAmountRows(notice),
      totalsConsistent: totals.isConsistent,
      totalsNote: totals.isConsistent
        ? 'Line items agree within ₹1 rounding tolerance.'
        : totals.discrepancyMessage || 'Incomplete breakdown — total cannot be verified.',
      uncertainties: buildAmountUncertainties(notice),
    },
    deadline: {
      status: resolvedDeadline.status,
      formattedDate: resolvedDeadline.formattedDate,
      remainingDays: resolvedDeadline.remainingDays,
      isExpired: resolvedDeadline.isExpired,
      summaryLabel: buildDeadlineSummaryLabel(resolvedDeadline),
      replyDaysAllowed: notice.replyDaysAllowed,
      isReceiptBased: Boolean(notice.isReceiptBased),
      deadlinePhrase: notice.deadlinePhrase ?? null,
      uncertainties: buildDeadlineUncertainties(notice, personalDetails, resolvedDeadline),
    },
    explanation: redactTextWithPersonalDetails(analysis.explanation, personalDetails),
    citations: {
      sectionsCited: notice.sectionsCited,
      rulesCited: notice.rulesCited,
      formsCited: notice.formsCited,
      references: citations,
      unverifiedCitations: orchestration?.grounding.unverifiedCitations ?? [],
    },
    escalation,
    documentChecklist: checklist,
    questionsForCa,
    draftReplyText: redactTextWithPersonalDetails(draftReplyText, personalDetails),
  }
}
