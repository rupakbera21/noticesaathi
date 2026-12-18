import { detectAmounts } from './amounts'
import { detectDates } from './deadlines'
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
  relativeDeadlinePhrase: string | null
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
  hasConflictingDeadlines: boolean
  hasInvalidDeadlineDate: boolean
}

// Regex patterns for GST notices
const GSTIN_REGEX =
  /\bGSTIN[\s:-]*(\[HIDDEN_\d+\])|(\[GSTIN_\d+\]|\b\d{2}[A-Z]{5}\d{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}\b)/i
const CITE_BAD_SUFFIX =
  '(?![0-9A-Za-z]|,\\d{2,3}\\b|/\\d|\\.\\d|[ \\t]*%|[ \\t]*(?:rupees|rs\\.?|inr|lakhs?|crores?|percent)\\b)'
const CITE_FIRST_ITEM = `\\d{1,4}[A-Za-z]?(?:\\s*\\(\\s*[0-9a-zA-Z]+\\s*\\))*${CITE_BAD_SUFFIX}`
const CITE_CONT_ITEM = `(?!19\\d{2}\\b|20\\d{2}\\b)${CITE_FIRST_ITEM}`
const SECTION_LIST_REGEX = new RegExp(
  `\\b(?:Sections?|Secs?\\.?)\\s*(${CITE_FIRST_ITEM}(?:\\s*(?:,|and|&)\\s*${CITE_CONT_ITEM})*)`,
  'gi'
)
const RULE_LIST_REGEX = new RegExp(
  `\\bRules?\\s*(${CITE_FIRST_ITEM}(?:\\s*(?:,|and|&)\\s*${CITE_CONT_ITEM})*)`,
  'gi'
)
const CITE_TOKEN_REGEX = new RegExp(CITE_FIRST_ITEM, 'g')
const FORM_REGEX =
  /\b(?:FORM\s+)?(ASMT[- ]?10|ASMT[- ]?11|DRC[- ]?01[A-Za-z]?|GSTR[- ]?3A|REG[- ]?17|RFD[- ]?08|GSTR[- ]?3B|GSTR[- ]?1|GSTR[- ]?9|DRC[- ]?03)\b/gi
const DIN_REGEX =
  /\b(?:DIN|Document Identification Number)[\s:-]*(\[(?:REFERENCE|HIDDEN)_\d+\]|[0-9A-Z]{10,25})(?![0-9A-Z])/i

const FRAUD_KEYWORDS = [
  'fraud',
  'wilful misstatement',
  'wilful mis-statement',
  'wilful suppression',
  'suppression of facts',
  'intent to evade',
]

const FRAUD_NEGATION =
  /\b(?:no|without(?:\s+any)?|not\s+involving|other\s+than|devoid\s+of|absence\s+of)\s+(?:any\s+)?(?:(?:allegation(?:s)?|evidence|proof|indication|finding)\s+(?:of\s+)?|element\s+of\s+)?(?:fraud|wilful|suppression)\b|\b(?:no\s+fraud\s+(?:is|was|has\s+been)\s+(?:alleged|found)|(?:fraud|wilful\s+misstatement|wilful\s+suppression|suppression\s+of\s+facts)\s+(?:is|was|are|were|has\s+been|have\s+been)\s+not\s+(?:alleged|found|established|proved|proven)|neither\s+fraud\s+nor)\b|\b(?:(?:has|have|had|did|does|do|is|are|was|were)\s+)?not\s+(?:alleged?|found|established|proved|proven|involving|involved)\s+(?:any\s+)?(?:allegation(?:s)?\s+of\s+)?(?:fraud|wilful|suppression)\b/i

const TAXPAYER_DENIAL =
  /\b(?:taxpayer|noticee|appellant|assessee|you)\s+(?:den(?:y|ies|ied)|disput(?:e|es|ed)|refut(?:e|es|ed)|rebut(?:s|ted)?|contended\s+(?:that\s+)?(?:there\s+was\s+)?no|claimed\s+(?:that\s+)?(?:there\s+was\s+)?no|submitted\s+(?:that\s+)?no|argued\s+(?:that\s+)?no)\b/i

const DEPARTMENT_ALLEGATION =
  /\b(?:department|officer|proper\s+officer|revenue)\s+(?:alleges?|has\s+alleged|contends?|establishes?|found)\b/i

function analyzeFraudContext(text: string): { hasFraud: boolean; deniedFraud: boolean } {
  let hasFraud = false
  let deniedFraud = false
  for (const rawClause of text.split(
    /[.;!\r\n]+|(?:,\s*|\s+)(?=(?:the\s+(?:department|officer|taxpayer|noticee)|however|but|yet|whereas|while|although)\b)/i
  )) {
    const clause = rawClause.trim()
    if (!clause) continue
    const lower = clause.toLowerCase()
    const mentionsFraud = FRAUD_KEYWORDS.some(kw => lower.includes(kw))
    if (!mentionsFraud) continue
    if (FRAUD_NEGATION.test(clause)) {
      deniedFraud = true
    } else if (DEPARTMENT_ALLEGATION.test(clause) || !TAXPAYER_DENIAL.test(clause)) {
      hasFraud = true
    } else {
      deniedFraud = true
    }
  }
  return { hasFraud, deniedFraud }
}

function extractCitationList(
  text: string,
  listRegex: RegExp,
  prefix: 'Section' | 'Rule'
): string[] {
  const out: string[] = []
  for (const m of text.matchAll(new RegExp(listRegex))) {
    const body = m[1] ?? ''
    for (const token of body.matchAll(CITE_TOKEN_REGEX)) {
      const cleaned = token[0].replace(/\s+/g, '')
      const num = Number.parseInt(cleaned, 10)
      if (num >= 1) out.push(`${prefix} ${cleaned}`)
    }
  }
  return Array.from(new Set(out))
}

function detectCitations(text: string): { sections: string[]; rules: string[]; forms: string[] } {
  const sections = extractCitationList(text, SECTION_LIST_REGEX, 'Section')
  const rules = extractCitationList(text, RULE_LIST_REGEX, 'Rule')

  const forms: string[] = []
  let fMatch: RegExpExecArray | null
  const fRegex = new RegExp(FORM_REGEX)
  while ((fMatch = fRegex.exec(text)) !== null) {
    if (fMatch[1]) {
      const normalizedForm = fMatch[1].toUpperCase().replace(/^([A-Z]+)[ -]?(\d+[A-Z]?)$/, '$1-$2')
      if (!forms.includes(normalizedForm)) {
        forms.push(normalizedForm)
      }
    }
  }

  return { sections, rules, forms }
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

const HEADER_FORM_REGEX =
  /\b(?:FORM\s+(?:GST\s+)?|Form\s+Type\s*:\s*(?:FORM\s+(?:GST\s+)?)?|Document\s*:\s*(?:FORM\s+(?:GST\s+)?)?|Notice\s*:\s*(?:FORM\s+(?:GST\s+)?)?)(ASMT[- ]?10|DRC[- ]?01A|DRC[- ]?01|GSTR[- ]?3A|REG[- ]?17|RFD[- ]?08)\b/i

const FORM_TO_TYPE: Record<string, NoticeType> = {
  'ASMT-10': 'ASMT_10_SCRUTINY',
  'DRC-01A': 'DRC_01A',
  'GSTR-3A': 'GSTR_3A_NON_FILER',
  'REG-17': 'REG_17_REGISTRATION_CANCEL',
  'RFD-08': 'RFD_08_REFUND_SCN',
}

function detectHeaderForm(text: string): string | null {
  const head = text.slice(0, 600)
  const m = head.match(HEADER_FORM_REGEX)
  if (!m?.[1]) return null
  return m[1].toUpperCase().replace(/^([A-Z]+)[ -]?(\d+[A-Z]?)$/, '$1-$2')
}

function classifyFromHeader(headerForm: string | null, hasFraud: boolean): NoticeType | null {
  if (headerForm === 'DRC-01') {
    return hasFraud ? 'DRC_01_DEMAND_FRAUD' : 'DRC_01_DEMAND_NON_FRAUD'
  }
  return headerForm ? (FORM_TO_TYPE[headerForm] ?? null) : null
}

function detectNoticeType(
  text: string,
  lower: string,
  forms: string[],
  sections: string[]
): { noticeType: NoticeType; hasFraud: boolean; deniedFraud: boolean } {
  const { hasFraud, deniedFraud } = analyzeFraudContext(text)
  const fromHeader = classifyFromHeader(detectHeaderForm(text), hasFraud)
  if (fromHeader) return { noticeType: fromHeader, hasFraud, deniedFraud }
  if (forms.includes('DRC-01A')) return { noticeType: 'DRC_01A', hasFraud, deniedFraud }

  for (const pattern of NOTICE_PATTERNS) {
    if (matchesPattern(pattern, lower, forms, sections)) {
      return { noticeType: pattern.type, hasFraud, deniedFraud }
    }
  }

  const hasDrcSection = sections.some(s => /^Section (?:73|74)(?:$|\()/i.test(s))
  const isSummons = sections.some(s => /^Section 70(?:$|\()/i.test(s))
  const isDrc01 =
    forms.includes('DRC-01') ||
    lower.includes('drc-01') ||
    hasDrcSection ||
    (!isSummons && lower.includes('show cause notice'))
  const noticeType = isDrc01
    ? hasFraud
      ? 'DRC_01_DEMAND_FRAUD'
      : 'DRC_01_DEMAND_NON_FRAUD'
    : 'OTHER_GST_NOTICE'
  return { noticeType, hasFraud, deniedFraud }
}

function detectIdentifiers(text: string) {
  const gstinMatch = text.match(GSTIN_REGEX)
  const dinMatch = text.match(DIN_REGEX)
  return {
    detectedGstin: (gstinMatch?.[1] ?? gstinMatch?.[2])?.toUpperCase() ?? null,
    detectedDinOrRef: dinMatch?.[1] ?? null,
    ...detectDates(text),
  }
}

/**
 * Deterministic rule-based extractor for GST notices.
 * Operates purely via pattern matching without any LLM calls.
 */
export function extractWithRules(rawNoticeText: string): RuleBasedExtractionResult {
  const text = rawNoticeText || ''
  const lower = text.toLowerCase()

  const citations = detectCitations(text)
  const typeResult = detectNoticeType(text, lower, citations.forms, citations.sections)
  const amounts = detectAmounts(text)
  const identifiers = detectIdentifiers(text)

  return {
    details: labelledDetails(text),
    ...identifiers,
    ...amounts,
    deniedFraud: typeResult.deniedFraud,
    detectedNoticeType: typeResult.noticeType,
    detectedSections: citations.sections,
    detectedRules: citations.rules,
    detectedForms: citations.forms,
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
