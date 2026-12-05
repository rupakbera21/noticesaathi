import { pageText, type ScanDocument, type SourceBox, type SourceLine } from './model'

export const FIELD_KEYS = [
  'form',
  'issue',
  'receipt',
  'deadline',
  'period',
  'taxPeriod',
  'tax',
  'interest',
  'penalty',
  'charges',
  'total',
  'citation',
  'allegation',
  'action',
  'documents',
] as const
export type FieldKey = (typeof FIELD_KEYS)[number]
export const AMOUNT_KEYS = ['tax', 'interest', 'penalty', 'charges', 'total'] as const
const DATE = String.raw`[0-9०-९০-৯]{1,4}[/.\-][0-9०-९০-৯]{1,2}[/.\-][0-9०-९০-৯]{2,4}|[0-9०-९০-৯]{1,2}\s+[\p{L}\p{M}]+\s+[0-9०-९০-৯]{4}`
const NUMBER = String.raw`(?:₹\s*|(?:Rs\.?|INR)\s*)?[0-9०-९০-৯][0-9०-९০-৯,]*(?:\.[0-9०-९০-৯]{1,2})?`
const start = (labels: string, value: string) =>
  new RegExp(String.raw`(?:^|[\s;])(?:${labels})\s*(?:is\s+|[:=–-]\s*)?(${value})`, 'iu')
const rest = String.raw`[^:;]{2,}`
const RULES: Record<FieldKey, RegExp> = {
  form: /\b((?:ASMT|DRC|GSTR|REG|RFD|MOV|APL|ADT|CMP|ITC)\s*[-–]?\s*\d{1,2}[A-Z]?)\b/i,
  issue: start(
    '(?:notice|issue)\\s+date|date\\s+of\\s+issue|issued\\s+on|जारी करने की तारीख|জারির তারিখ',
    DATE
  ),
  receipt: start(
    'date\\s+of\\s+(?:receipt|service)|(?:receipt|service)\\s+date|(?:received|served)\\s+on|प्राप्ति की तारीख|প্রাপ্তির তারিখ',
    DATE
  ),
  deadline: start(
    '(?:reply|response)(?:\\s+is)?\\s+(?:deadline|due(?:\\s+by)?)|(?:reply|respond|submit)(?:\\s+[^:;,]{1,40})?\\s+(?:on\\s+or\\s+before|by)|last\\s+date|उत्तर की अंतिम तिथि|উত্তরের শেষ তারিখ',
    DATE
  ),
  period: new RegExp(
    String.raw`(?:^|\s)((?:within\s+)?[0-9०-९০-৯]{1,3}\s+(?:days?|दिन|দিন)(?:\s+(?:from|of|after)[^.;]+)?)`,
    'iu'
  ),
  taxPeriod: start('tax\\s+period|financial\\s+year|assessment\\s+period|कर अवधि|কর মেয়াদ', rest),
  tax: start('tax\\s+(?:amount|demand|payable)|tax|कर की राशि|করের পরিমাণ', NUMBER),
  interest: new RegExp(
    String.raw`(?:^|[\s;])(?:interest\s+under\s+(?:sec(?:tion)?\.?\s*)?[0-9०-९০-৯]+[A-Z]?(?:\([\p{L}\p{N}]+\))*\s*(?:is\s+|[:=–-]\s*)|(?:interest(?:\s+(?:amount|demand|payable))?|ब्याज|সুদ)\s*(?:is\s+|[:=–-]\s*)?)(${NUMBER})`,
    'iu'
  ),
  penalty: start('penalt(?:y|ies)(?:\\s+(?:amount|demand|payable))?|दंड|জরিমানা', NUMBER),
  charges: start('other\\s+charges|late\\s+fee|fees?|अन्य शुल्क|অন্যান্য চার্জ', NUMBER),
  total: start(
    '(?:grand\\s+)?total(?:\\s+(?:stated|amount|demand|payable)){0,2}|कुल मांग|মোট দাবি',
    NUMBER
  ),
  citation:
    /((?:\bsections?|\brules?|§|धारा|नियम|ধারা|বিধি)\s*[0-9०-९০-৯]+[\p{L}]?(?:\s*\([\p{L}\p{N}]+\))*)/iu,
  allegation:
    /((?:allegations?|grounds?|discrepanc(?:y|ies)|mismatch|alleged|suppression|fraud|आरोप|অভিযোগ)\b[^\n]*)/iu,
  action:
    /((?:required actions?|you (?:are (?:required|directed)|must)|please submit|show cause|आवश्यक कार्रवाई|প্রয়োজনীয় পদক্ষেপ)[^\n]*)/iu,
  documents:
    /((?:documents? (?:required|requested)|(?:required|requested|supporting) documents?|produce the following|दस्तावेज़|নথি)[^\n]*)/iu,
}

export type Occurrence = {
  id: string
  field: FieldKey
  page: number
  line: number
  start: number
  end: number
  value: string
  excerpt: string
  box?: SourceBox
  lowConfidence: boolean
}
export type ReviewEdits = {
  replacements: Record<string, string>
  pages: Record<number, string>
}
export const emptyReview = (): ReviewEdits => ({ replacements: {}, pages: {} })

export function normalizedDigits(value: string) {
  return value.replace(/[०-९০-৯]/g, c =>
    String(c.charCodeAt(0) - (c >= '০' ? '০' : '०').charCodeAt(0))
  )
}

export function readAmount(value: string) {
  const digits = normalizedDigits(value)
    .replace(/^(?:₹|Rs\.?|INR)\s*/i, '')
    .trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(digits))
    return null
  const cents = Math.round(Number(digits.replaceAll(',', '')) * 100)
  return Number.isSafeInteger(cents) ? cents : null
}

export function ambiguousDate(value: string) {
  const match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-]\d{2,4}$/.exec(normalizedDigits(value.trim()))
  return !!match && Number(match[1]) <= 12 && Number(match[2]) <= 12 && match[1] !== match[2]
}

const MATCHERS = FIELD_KEYS.map(field => ({ field, rule: RULES[field] }))

function lineFields(line: SourceLine, lineIndex: number, page: number, edited: boolean) {
  const occurrences: Occurrence[] = []
  if (line.text.length > 2400) return occurrences
  for (const { field, rule } of MATCHERS) {
    const matcher = new RegExp(rule.source, rule.flags + 'gd')
    for (const match of line.text.matchAll(matcher)) {
      const range = match.indices?.[1]
      const value = match[1]?.trimEnd()
      if (!range || !value || value.length > 1200) continue
      const start = range[0]
      const end = start + value.length
      if (occurrences.some(o => o.start < end && o.end > start)) continue
      occurrences.push({
        id: [page, lineIndex, field, start, edited ? 'edited' : 'source'].join(':'),
        field,
        page,
        line: lineIndex,
        start,
        end,
        value,
        excerpt: line.text,
        box: line.box,
        lowConfidence: (line.confidence ?? 100) < 78,
      })
    }
  }
  return occurrences
}

export function collectFields(doc: ScanDocument, pages: ReviewEdits['pages'] = {}) {
  return doc.pages.flatMap(page => {
    const editable = pages[page.number]
    const lines = editable === undefined ? page.lines : editable.split('\n').map(text => ({ text }))
    return lines.flatMap((line, i) => lineFields(line, i, page.number, editable !== undefined))
  })
}

export function reviewedPages(doc: ScanDocument, edits: ReviewEdits) {
  if (Object.keys(edits.replacements).length === 0)
    return doc.pages.map(p => edits.pages[p.number] ?? pageText(p))
  const all = collectFields(doc, edits.pages)
  return doc.pages.map(page => {
    const byLine = new Map<number, Occurrence[]>()
    for (const occurrence of all) {
      if (occurrence.page !== page.number || !Object.hasOwn(edits.replacements, occurrence.id))
        continue
      const group = byLine.get(occurrence.line) ?? []
      group.push(occurrence)
      byLine.set(occurrence.line, group)
    }
    return (edits.pages[page.number] ?? pageText(page))
      .split('\n')
      .map((line, index) => {
        for (const hit of (byLine.get(index) ?? []).sort((a, b) => b.start - a.start)) {
          const replacement =
            (edits.replacements[hit.id] ?? '').replace(/[\r\n]+/g, ' ').trim() || '[Not stated]'
          line = line.slice(0, hit.start) + replacement + line.slice(hit.end)
        }
        return line
      })
      .join('\n')
  })
}

export function setPageText(
  doc: ScanDocument,
  edits: ReviewEdits,
  page: number,
  text: string
): ReviewEdits {
  const current = doc.pages.find(p => p.number === page)
  if (!current) return edits
  const replacements = { ...edits.replacements }
  for (const id of Object.keys(replacements)) if (id.startsWith(page + ':')) delete replacements[id]
  return { replacements, pages: { ...edits.pages, [page]: text } }
}

// Only this reviewed representation may be handed to the future guided masking
// component. Do not submit review fields, original text, filenames, or images beside it.
export const reviewedText = (doc: ScanDocument, edits: ReviewEdits) =>
  reviewedPages(doc, edits)
    .filter(t => t.trim())
    .join('\n\n')

export function reviewFlags(doc: ScanDocument, edits: ReviewEdits) {
  const fields = collectFields(doc, edits.pages)
  const values = (key: FieldKey) => [
    ...new Set(
      fields
        .filter(f => f.field === key)
        .map(f => (edits.replacements[f.id] ?? f.value).trim())
        .filter(Boolean)
    ),
  ]
  const conflicts = FIELD_KEYS.filter(
    k => !['citation', 'allegation', 'action', 'documents'].includes(k) && values(k).length > 1
  )
  const ambiguous = (['issue', 'receipt', 'deadline'] as const).filter(k =>
    values(k).some(ambiguousDate)
  )
  const invalidAmount = AMOUNT_KEYS.filter(k => values(k).some(v => readAmount(v) === null))
  const total = values('total')
  const items = AMOUNT_KEYS.filter(k => k !== 'total').flatMap(k => values(k))
  const canCompare =
    total.length === 1 &&
    items.length > 0 &&
    !invalidAmount.length &&
    !conflicts.some(k => (AMOUNT_KEYS as readonly FieldKey[]).includes(k))
  const totalsDiffer =
    canCompare &&
    items.reduce((sum, v) => sum + (readAmount(v) ?? 0), 0) !== readAmount(total[0] ?? '')
  const missingReceipt =
    !values('receipt').length &&
    !values('deadline').length &&
    values('period').some(v => /receipt|served|service|प्राप्त|প্রাপ্ত/iu.test(v))
  const unreadable = doc.pages
    .filter(p => p.mode === 'unreadable' && !(edits.pages[p.number] ?? '').trim())
    .map(p => p.number)
  const lowConfidence = fields.some(f => f.lowConfidence && !(f.id in edits.replacements))
  return {
    conflicts,
    ambiguous,
    invalidAmount,
    totalsDiffer,
    missingReceipt,
    unreadable,
    lowConfidence,
  }
}
