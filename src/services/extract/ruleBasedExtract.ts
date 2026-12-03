import { detectAmounts } from './amounts'
import { ExtractedNotice, NoticeType } from '../../schemas/notice'

export interface DiscrepancyFlag {
  field: string
  ruleValue: string | number | null
  modelValue: string | number | null
  message: string
}

export interface RuleBasedExtractionResult {
  detectedNoticeType: NoticeType
  detectedSections: string[]
  detectedRules: string[]
  detectedForms: string[]
  detectedGstin: string | null
  detectedDinOrRef: string | null
  details: ReturnType<typeof labelledDetails>
  issueDate: string | null
  deadlinePhrase: string | null
  deniedFraud: boolean
  sources: Record<string, { status: 'stated' | 'absent' | 'uncertain'; phrase: string }>
  detectedOtherAmount: number | null
  detectedDates: string[]
  detectedServiceDate: string | null
  detectedExplicitDeadline: string | null
  replyDaysAllowed: number | null
  isReceiptBased: boolean
  detectedTaxAmount: number | null
  detectedInterestAmount: number | null
  detectedPenaltyAmount: number | null
  detectedTotalAmount: number | null
  hasFraudAllegations: boolean
}

// Regex patterns for GST notices
const GSTIN_REGEX = /\b\d{2}[A-Z]{5}\d{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}\b/i
const SECTION_REGEX = /\b(?:Section|Sec\.?)\s*(\d{1,3}[A-Za-z]?(?:\([0-9a-zA-Z]+\))*)/gi
const RULE_REGEX = /\bRule\s*(\d{1,3}[A-Za-z]?(?:\([0-9a-zA-Z]+\))*)/gi
const FORM_REGEX =
  /\b(?:FORM\s+)?(ASMT[- ]?10|DRC[- ]?01[A-Za-z]?|GSTR[- ]?3A|REG[- ]?17|RFD[- ]?08|GSTR[- ]?3B|GSTR[- ]?1|GSTR[- ]?9)\b/gi
const DIN_REGEX = /\b(?:DIN|Document Identification Number)[\s:-]*([0-9A-Z]{10,25})\b/i
const REPLY_DAYS_REGEX = /\b(?:within|period of)\s+(\d{1,2})\s+days\b/i

const FRAUD_KEYWORDS = [
  'fraud',
  'wilful misstatement',
  'wilful mis-statement',
  'suppression of facts',
  'intent to evade',
]

function detectCitations(text: string): { sections: string[]; rules: string[]; forms: string[] } {
  const sections: string[] = []
  let sMatch: RegExpExecArray | null
  const sRegex = new RegExp(SECTION_REGEX)
  while ((sMatch = sRegex.exec(text)) !== null) {
    if (sMatch[1]) sections.push(`Section ${sMatch[1]}`)
  }

  const rules: string[] = []
  let rMatch: RegExpExecArray | null
  const rRegex = new RegExp(RULE_REGEX)
  while ((rMatch = rRegex.exec(text)) !== null) {
    if (rMatch[1]) rules.push(`Rule ${rMatch[1]}`)
  }

  const forms: string[] = []
  let fMatch: RegExpExecArray | null
  const fRegex = new RegExp(FORM_REGEX)
  while ((fMatch = fRegex.exec(text)) !== null) {
    if (fMatch[1]) {
      const normalizedForm = fMatch[1].replace(/\s+/g, '-').toUpperCase()
      if (!forms.includes(normalizedForm)) {
        forms.push(normalizedForm)
      }
    }
  }

  return {
    sections: Array.from(new Set(sections)),
    rules: Array.from(new Set(rules)),
    forms: Array.from(new Set(forms)),
  }
}

interface NoticePatternMatcher {
  type: NoticeType
  form?: string
  keyword?: string
  section?: string
}

const NOTICE_PATTERNS: NoticePatternMatcher[] = [
  { type: 'ASMT_10_SCRUTINY', form: 'ASMT-10', keyword: 'scrutiny of return', section: '61' },
  { type: 'GSTR_3A_NON_FILER', form: 'GSTR-3A', keyword: 'non-filer', section: '46' },
  {
    type: 'REG_17_REGISTRATION_CANCEL',
    form: 'REG-17',
    keyword: 'cancellation of registration',
    section: '29',
  },
  { type: 'RFD_08_REFUND_SCN', form: 'RFD-08', keyword: 'rejection of refund' },
]

function matchesPattern(
  p: NoticePatternMatcher,
  lower: string,
  forms: string[],
  sections: string[]
): boolean {
  if (p.form && forms.includes(p.form)) return true
  if (p.keyword && lower.includes(p.keyword)) return true
  if (p.section) {
    const targetSection = p.section
    if (
      sections.some(
        s => s === 'Section ' + targetSection || s.startsWith('Section ' + targetSection + '(')
      )
    )
      return true
  }
  return false
}

function detectNoticeType(
  lower: string,
  forms: string[],
  sections: string[]
): { noticeType: NoticeType; hasFraud: boolean } {
  const assertions = lower.replace(
    /\b(?:no|without|not involving)\s+(?:allegation of\s+)?fraud\b/g,
    ''
  )
  const hasFraud = FRAUD_KEYWORDS.some(kw => assertions.includes(kw))
  if (forms.includes('DRC-01A')) return { noticeType: 'DRC_01A', hasFraud }

  for (const pattern of NOTICE_PATTERNS) {
    if (matchesPattern(pattern, lower, forms, sections)) {
      return { noticeType: pattern.type, hasFraud }
    }
  }

  if (
    forms.includes('DRC-01') ||
    lower.includes('drc-01') ||
    lower.includes('show cause notice') ||
    lower.includes('demand')
  ) {
    return { noticeType: hasFraud ? 'DRC_01_DEMAND_FRAUD' : 'DRC_01_DEMAND_NON_FRAUD', hasFraud }
  }

  return { noticeType: 'OTHER_GST_NOTICE', hasFraud }
}

function replyDays(text: string) {
  const n = text.match(REPLY_DAYS_REGEX)?.[1]
  if (n) return Number(n)
  return /within thirty days/i.test(text) ? 30 : /within fifteen days/i.test(text) ? 15 : null
}
function detectIdentifiers(text: string) {
  const gstinMatch = text.match(GSTIN_REGEX)
  const dinMatch = text.match(DIN_REGEX)

  const detectedDates = Array.from(
    text.matchAll(/\b(?:\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})\b/g)
  ).map(m => m[0])
  const serviceDateMatch = text.match(
    /(?:served on|date of service|service date)[\s:]+((?:\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}))(?!\d)/i
  )
  const explicitDeadlineMatch = text.match(
    /(?:reply (?:on or )?before|reply deadline|reply due date|furnish reply by)[\s:]+((?:\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}))(?!\d)/i
  )
  const isReceiptBased = receiptBased(text)
  return {
    detectedGstin: gstinMatch ? gstinMatch[0].toUpperCase() : null,
    detectedDinOrRef: dinMatch?.[1] ?? null,
    replyDaysAllowed: replyDays(text),
    ...sourceDates(text, explicitDeadlineMatch),
    detectedDates,
    detectedServiceDate: serviceDateMatch?.[1] ?? null,
    detectedExplicitDeadline: explicitDeadlineMatch?.[1] ?? null,
    isReceiptBased,
  }
}
function sourceDates(text: string, explicitDeadlineMatch: RegExpMatchArray | null) {
  return {
    issueDate:
      text.match(
        /(?:^|\n)\s*(?:notice date|date of issue|date)\s*:\s*(\d{1,4}[/-]\d{1,2}[/-]\d{1,4})/i
      )?.[1] ?? null,
    deadlinePhrase:
      explicitDeadlineMatch?.[0] ??
      text.match(/(?:within|period of)\s+[^.\n]{1,120}/i)?.[0] ??
      null,
  }
}
function receiptBased(text: string) {
  return (
    /\b(?:within|period of)\s+(?:\d{1,2}|thirty|fifteen)\s+days\s+(?:of|from)(?:\s+the)?\s+(?:date\s+of\s+)?(?:receipt|service)\b/i.test(
      text
    ) ||
    /\bwithin\s+\d{1,2}\s+days\s+of\s+receipt\b/i.test(text) ||
    /\b(?:receipt|service)\s+of\s+this\s+notice\b/i.test(text)
  )
}

/**
 * Deterministic rule-based extractor for GST notices.
 * Operates purely via pattern matching without any LLM calls.
 */
export function extractWithRules(rawNoticeText: string): RuleBasedExtractionResult {
  const text = rawNoticeText || ''
  const lower = text.toLowerCase()

  const citations = detectCitations(text)
  const typeResult = detectNoticeType(lower, citations.forms, citations.sections)
  const amounts = detectAmounts(text)
  const identifiers = detectIdentifiers(text)

  return {
    details: labelledDetails(text),
    ...identifiers,
    ...amounts,
    deniedFraud: /\b(?:no|without) fraud\b/i.test(text),
    detectedNoticeType: typeResult.noticeType,
    detectedSections: citations.sections,
    detectedRules: citations.rules,
    detectedForms: citations.forms,
    detectedGstin: identifiers.detectedGstin,
    detectedDinOrRef: identifiers.detectedDinOrRef,
    detectedDates: identifiers.detectedDates,
    detectedServiceDate: identifiers.detectedServiceDate,
    detectedExplicitDeadline: identifiers.detectedExplicitDeadline,
    replyDaysAllowed: identifiers.replyDaysAllowed,
    isReceiptBased: identifiers.isReceiptBased,
    detectedTaxAmount: amounts.detectedTaxAmount,
    detectedInterestAmount: amounts.detectedInterestAmount,
    detectedPenaltyAmount: amounts.detectedPenaltyAmount,
    detectedTotalAmount: amounts.detectedTotalAmount,
    hasFraudAllegations: typeResult.hasFraud,
  }
}

/**
 * Cross-checks model extracted notice against deterministic rule extraction.
 * Any mismatch generates a discrepancy flag for the review screen.
 */
export function crossCheckExtractions(
  model: ExtractedNotice,
  rules: RuleBasedExtractionResult
): DiscrepancyFlag[] {
  const flags: DiscrepancyFlag[] = []

  if (
    rules.detectedNoticeType !== 'OTHER_GST_NOTICE' &&
    model.noticeType !== rules.detectedNoticeType
  ) {
    flags.push({
      field: 'noticeType',
      ruleValue: rules.detectedNoticeType,
      modelValue: model.noticeType,
      message: `Notice type discrepancy: Rule-based analysis detected ${rules.detectedNoticeType}, but AI identified ${model.noticeType}.`,
    })
  }

  if (
    rules.detectedGstin &&
    model.taxpayerGstin &&
    rules.detectedGstin !== model.taxpayerGstin.toUpperCase()
  ) {
    flags.push({
      field: 'taxpayerGstin',
      ruleValue: rules.detectedGstin,
      modelValue: model.taxpayerGstin,
      message: `GSTIN mismatch: Rule extractor found ${rules.detectedGstin}, model extracted ${model.taxpayerGstin}.`,
    })
  }

  if (
    rules.replyDaysAllowed !== null &&
    model.replyDaysAllowed !== null &&
    rules.replyDaysAllowed !== model.replyDaysAllowed
  ) {
    flags.push({
      field: 'replyDaysAllowed',
      ruleValue: rules.replyDaysAllowed,
      modelValue: model.replyDaysAllowed,
      message: `Reply days mismatch: Notice text mentions "${rules.replyDaysAllowed} days", model extracted ${model.replyDaysAllowed} days.`,
    })
  }

  if (
    rules.detectedTaxAmount !== null &&
    typeof model.taxDemand === 'number' &&
    Math.abs(rules.detectedTaxAmount - model.taxDemand) > 10
  ) {
    flags.push({
      field: 'taxDemand',
      ruleValue: rules.detectedTaxAmount,
      modelValue: model.taxDemand,
      message: `Tax demand mismatch: Extracted ₹${model.taxDemand}, but pattern match found ₹${rules.detectedTaxAmount}.`,
    })
  }

  return flags
}

function labelledDetails(text: string) {
  const field = (label: string) =>
    text
      .match(new RegExp('(?:^|\\n)\\s*(?:' + label + '):[ \\t]*([^\\n]{1,500})', 'i'))?.[1]
      ?.trim() || null
  return {
    authority: field('issuing authority|issued by'),
    name: field('legal name|trade name'),
    period: field('tax period'),
    reference: field('reference no\\.?|reference number'),
    grounds: field('stated grounds|allegation'),
    documents: field('documents requested'),
  }
}
