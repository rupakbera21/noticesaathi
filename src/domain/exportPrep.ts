import { ExtractedNotice, NoticeType } from '@/schemas/notice'
import { EscalationResult } from './escalation'
import type { ChecklistItem, ExportAnalysisInput, PersonalDetailsReview } from './exportTypes'
import { getSuggestedDocuments } from './noticeMetadata'

const AMOUNT_LABELS: Record<string, string> = {
  taxDemand: 'Tax Demand',
  interestDemand: 'Interest stated in notice',
  penaltyDemand: 'Penalty stated in notice',
  otherDemand: 'Other Late Fee / Fees',
  totalStatedDemand: 'Total Stated Demand',
}

export function buildDocumentChecklist(
  notice: ExtractedNotice,
  escalation: EscalationResult
): ChecklistItem[] {
  const items: ChecklistItem[] = []
  const seen = new Set<string>()
  const add = (label: string, source: ChecklistItem['source']) => {
    const clean = label.trim()
    const key = clean.toLowerCase()
    if (!clean || seen.has(key)) return
    seen.add(key)
    items.push({ id: `doc-${items.length + 1}`, label: clean, source, checked: false })
  }

  for (const doc of notice.documentsRequested) add(doc, 'Requested in notice')
  const suggested = notice.suggestedDocuments?.length
    ? notice.suggestedDocuments
    : getSuggestedDocuments(notice.noticeType)
  for (const doc of suggested) add(doc, 'Recommended')

  add('Copy of all pages of the original GST notice and GST portal ARN screenshot', 'Recommended')
  add(
    'GSTR-1, GSTR-2B, and GSTR-3B returns with Electronic Credit/Cash Ledger statements',
    'Recommended'
  )

  if (escalation.shouldEscalate) {
    add('Draft Section 75(4) Personal Hearing request letter', 'Escalation')
    add('Supporting tax invoices, e-way bills, and bank payment proofs', 'Escalation')
  }
  return items
}

function getNoticeSpecificCaQuestions(notice: ExtractedNotice): string[] {
  const byType: Partial<Record<NoticeType, string>> = {
    ASMT_10_SCRUTINY:
      'For this ASMT-10 scrutiny notice, can we reconcile GSTR-3B against GSTR-2B/GSTR-1 before filing FORM GST ASMT-11, and do supplier mismatches fall under Circular 183/15/2022-GST?',
    DRC_01A:
      'For this DRC-01A intimation, should we accept any undisputed portion in Part B to reduce penalty exposure, or submit formal objections before a DRC-01 Show Cause Notice is issued?',
    DRC_01_DEMAND_NON_FRAUD:
      'Does this Section 73 DRC-01 demand fall within statutory limitation, and should we request a personal hearing under Section 75(4)?',
    DRC_01_DEMAND_FRAUD:
      'What factual and documentary evidence is required to contest the Section 74 fraud/suppression allegation and seek reclassification or penalty relief?',
    GSTR_3A_NON_FILER:
      'Have all pending GSTR-3B returns been filed, or must we file immediately within the Section 46 notice period to prevent best-judgment assessment under Section 62?',
    REG_17_REGISTRATION_CANCEL:
      'What compliance gaps triggered this REG-17 notice, and what proof of active business operations is needed to file REG-18 and avoid registration suspension?',
    RFD_08_REFUND_SCN:
      'Which refund eligibility conditions or supporting proofs under Section 54 must be submitted in FORM GST RFD-09 to prevent rejection?',
  }
  return [
    byType[notice.noticeType] ??
      'What is the recommended statutory response strategy for this GST communication?',
  ]
}

function addFlagAndDeadlineQuestions(
  questions: Set<string>,
  analysis: ExportAnalysisInput,
  deadlineStatus: 'explicit' | 'derived' | 'uncertain'
) {
  if (deadlineStatus === 'uncertain' || analysis.notice.isReceiptBased) {
    questions.add(
      'Because the reply deadline is uncertain or depends on receipt date, what is the legally binding due date and do we need an adjournment request?'
    )
  }
  const hasFlags =
    (analysis.orchestration?.discrepancyFlags.length ?? 0) > 0 ||
    (analysis.orchestration?.grounding.unverifiedCitations.length ?? 0) > 0
  if (hasFlags) {
    questions.add(
      'Please verify the flagged extraction discrepancies or unverified statutory references against the original notice.'
    )
  }
}

export function buildQuestionsForCa(
  analysis: ExportAnalysisInput,
  deadlineStatus: 'explicit' | 'derived' | 'uncertain'
): string[] {
  const questions = new Set<string>(getNoticeSpecificCaQuestions(analysis.notice))
  if (analysis.escalation.shouldEscalate) {
    questions.add(
      `Escalation is flagged (${analysis.escalation.riskLevel} risk). What immediate representation or Section 75(4) personal hearing steps should we take before filing on the GST portal?`
    )
  }
  if (!analysis.totals.isConsistent || analysis.totals.hasDiscrepancy) {
    questions.add(
      'The itemized tax, interest, and penalty breakdown does not match the stated total (or is incomplete). How should we verify the department’s arithmetic?'
    )
  }
  const uncertain = Object.entries(analysis.notice.amountSources ?? {})
    .filter(([, v]) => v.status === 'uncertain')
    .map(([k]) => AMOUNT_LABELS[k] ?? k)
  if (uncertain.length > 0) {
    questions.add(
      `The figures for ${uncertain.join(', ')} were unclear in the extracted text. Can we verify the exact amounts from the portal notice PDF?`
    )
  }
  questions.add(
    'Can you independently compute and verify Section 50 interest and Section 47 late fees (if any) using actual filing and payment dates?'
  )
  addFlagAndDeadlineQuestions(questions, analysis, deadlineStatus)
  return Array.from(questions)
}

export function buildDefaultEditableDraft(
  notice: ExtractedNotice,
  personalDetails: PersonalDetailsReview,
  checklist: ChecklistItem[]
): string {
  const ref = personalDetails.noticeReferenceNumber.trim() || '[notice reference]'
  const authority = personalDetails.issuingAuthority.trim() || '[issuing authority]'
  const gstin = personalDetails.taxpayerGstin.trim() || '[GSTIN]'
  const tradeName = personalDetails.taxpayerTradeName.trim() || '[signatory / trade name]'
  const period = personalDetails.taxPeriod.trim() || '[tax period]'
  const grounds = notice.statedGrounds.join('; ') || '[verify grounds against original notice]'
  const enclosed = checklist.filter(item => item.checked).map(item => `- ${item.label}`)

  return [
    'DRAFT — requires factual and professional review before submission',
    `Date: ${new Date().toISOString().slice(0, 10)}`,
    `To: ${authority}`,
    `Subject: Reply to Notice ${ref} (GSTIN: ${gstin}, Tax Period: ${period})`,
    `Notice allegations (not admissions): ${grounds}`,
    'Taxpayer submissions:\n[Add confirmed facts, invoice/return reconciliation details, and payment proofs here]',
    enclosed.length > 0
      ? `Enclosed documents:\n${enclosed.join('\n')}`
      : 'Enclosed documents:\n[List only documents actually enclosed]',
    'Prayer: Kindly consider the above submissions and drop the proposed demand / grant a personal hearing under Section 75(4) before passing any adverse order.',
    `Yours faithfully,\n${tradeName}`,
  ].join('\n\n')
}
