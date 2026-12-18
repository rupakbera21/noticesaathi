import {
  ADDRESS_LABELS,
  BANK_LABELS,
  NAME_LABELS,
  NEXT_FIELD,
  PHONE_LABELS,
  REFERENCE_LABELS,
  WEAK_NAME_LABELS,
} from './patterns'
import { Category, Confidence, Span } from './types'

const SEPARATOR = '[ \\t]*(?::|：|=|\\||[ \\t][-–—])[ \\t]*'

function labelRegex(labels: string[], separator = SEPARATOR): RegExp {
  // A label must not be the tail of a longer word ("Taluka address", "ADIN").
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${labels.join('|')})${separator}`, 'giu')
}

function span(start: number, end: number, category: Category, confidence: Confidence): Span {
  return { start, end, category, confidence }
}

/** Trims spaces and trailing punctuation without moving offsets inside the value. */
export function trimRange(text: string, start: number, end: number): [number, number] {
  while (start < end && /[\s,;:|–—-]/.test(text.charAt(start))) start++
  while (end > start && /[\s,;:|–—.।-]/.test(text.charAt(end - 1))) end--
  return [start, end]
}

function lineEnd(text: string, from: number): number {
  const at = text.indexOf('\n', from)
  return at === -1 ? text.length : at
}

function fieldEnd(text: string, from: number): number {
  const end = lineEnd(text, from)
  const line = text.slice(from, end)
  const value = line.trimStart()
  const next = NEXT_FIELD.exec(value)
  return next ? end - value.length + next.index : end
}

const startsLine = (text: string, index: number) =>
  /(?:^|\n)[ \t]*$/.test(text.slice(Math.max(0, index - 80), index))

const NAME_STOPWORD =
  /^(?:of|is|was|are|were|the|for|under|in|on|to|by|as|and|or|shall|has|have|not|cited|stated)\b/i

function nameSpans(text: string, labels: string[], confidence: Confidence) {
  const out: Span[] = []
  for (const match of text.matchAll(labelRegex(labels))) {
    // Weak labels count only at the start of a line.
    if (confidence === 'possible' && !startsLine(text, match.index)) continue
    let from = match.index + match[0].length
    from += /^M\/s\.?\s*/i.exec(text.slice(from))?.[0].length ?? 0
    const [start, end] = trimRange(text, from, fieldEnd(text, from))
    if (end - start >= 2 && end - start <= 120) out.push(span(start, end, 'NAME', confidence))
  }
  return out
}

/** Strong name labels without a colon, e.g. "Legal Name Indigo Newt Sample Works". */
function colonlessNameSpans(text: string): Span[] {
  const out: Span[] = []
  for (const match of text.matchAll(labelRegex(NAME_LABELS, '[ \\t]+'))) {
    let from = match.index + match[0].length
    if (/^[:：=|\-–—]/.test(text.slice(from))) continue
    from += /^M\/s\.?[ \t]*/i.exec(text.slice(from))?.[0].length ?? 0
    const rest = text.slice(from, fieldEnd(text, from))
    if (NAME_STOPWORD.test(rest) || !/^[\p{Lu}\p{Lo}]/u.test(rest)) continue
    const [start, end] = trimRange(text, from, from + rest.length)
    if (end - start >= 2 && end - start <= 120) out.push(span(start, end, 'NAME', 'likely'))
  }
  return out
}

/** Names after honorifics (Shri, Smt, Mr, Mrs, Ms, Dr), including initials like R. K. */
function honorificNameSpans(text: string): Span[] {
  const out: Span[] = []
  const pattern =
    /(?<![\p{L}\p{N}])(?:Shri|Smt\.?|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)[ \t]+((?:[A-Z]\.[ \t]*)*[A-Z][a-zA-Z'’-]+(?:[ \t]+(?:[A-Z]\.[ \t]*)*[A-Z][a-zA-Z'’-]+){0,3})(?![\p{L}\p{N}])/gu
  for (const match of text.matchAll(pattern)) {
    const value = match[1] ?? ''
    if (!/[a-z]/.test(value)) continue
    const from = match.index + match[0].length - value.length
    const [start, end] = trimRange(text, from, from + value.length)
    if (end - start >= 2) out.push(span(start, end, 'NAME', 'likely'))
  }
  return out
}

const DESIGNATION_SUFFIX =
  /,[ \t]*(?:Superintendent|Assistant Commissioner|Deputy Commissioner|Joint Commissioner|Additional Commissioner|Commissioner|Proper Officer|Inspector|Tax Officer|CGST|SGST|IGST|GST)\b/i

/** Officer/issuer names after "Issued by", stopping before designation suffixes. */
function issuedBySpans(text: string): Span[] {
  const out: Span[] = []
  const pattern = /(?<![\p{L}\p{N}])(?:issued|signed|ordered)[ \t]+by[ \t]*(?::|：|=|\|)?[ \t]*/giu
  for (const match of text.matchAll(pattern)) {
    const from = match.index + match[0].length
    const rawLine = text.slice(from, fieldEnd(text, from))
    const desig = DESIGNATION_SUFFIX.exec(rawLine)
    const sliceEnd = desig ? from + desig.index : from + rawLine.length
    const [start, end] = trimRange(text, from, sliceEnd)
    const val = text.slice(start, end)
    if (
      end - start >= 3 &&
      end - start <= 100 &&
      /^[\p{Lu}\p{Lo}]/u.test(val) &&
      !NAME_STOPWORD.test(val)
    ) {
      out.push(span(start, end, 'NAME', 'likely'))
    }
  }
  return out
}

const NON_NAME_LINE =
  /^(?:FORM\b|GSTIN\b|PAN\b|Date\b|Dated\b|Subject\b|Phone\b|Mobile\b|Email\b|E-mail\b|Superintendent\b|Proper Officer\b|Commissioner\b|Assistant\b|Deputy\b|Tax\b)/i

/** Names on the line immediately following a closing salutation ("Yours faithfully,"). */
function closingNameSpans(text: string): Span[] {
  const out: Span[] = []
  const pattern =
    /(?:^|\n)[ \t]*(?:Yours faithfully|Yours sincerely|Faithfully|Sincerely|Regards)[ \t]*,[ \t]*\r?\n[ \t]*([^\r\n]{2,80})/giu
  for (const match of text.matchAll(pattern)) {
    const raw = match[1] ?? ''
    const from = match.index + match[0].length - raw.length
    const [start, end] = trimRange(text, from, from + raw.length)
    const val = text.slice(start, end)
    if (end - start >= 2 && !NON_NAME_LINE.test(val) && /^[\p{Lu}\p{Lo}]/u.test(val)) {
      out.push(span(start, end, 'NAME', 'likely'))
    }
  }
  return out
}

const GENERIC_SALUTATION =
  /^(?:Sir|Madam|Sir\/Madam|Sir\s+or\s+Madam|Taxpayer|Noticee|Dealer|Applicant|Assessee|All\s+Concerned|Whom\s+It\s+May\s+Concern)$/i

/** Names in personal salutations ("Dear Shalini Placeholder,"), keeping generic salutations visible. */
function salutationNameSpans(text: string): Span[] {
  const out: Span[] = []
  const pattern =
    /(?:^|\n)[ \t]*Dear[ \t]+((?:(?:Shri|Smt\.?|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)[ \t]+)?[\p{Lu}][\p{L}\p{M}'’.-]*(?:[ \t]+[\p{Lu}][\p{L}\p{M}'’.-]*){0,4})[ \t]*[,:]/gu
  for (const match of text.matchAll(pattern)) {
    const raw = match[1] ?? ''
    const from = match.index + match[0].length - match[0].slice(match[0].indexOf(raw)).length
    const [start, end] = trimRange(text, from, from + raw.length)
    const val = text.slice(start, end)
    if (end - start >= 2 && !GENERIC_SALUTATION.test(val)) {
      out.push(span(start, end, 'NAME', 'likely'))
    }
  }
  return out
}

/** "M/s Some Business" without a label: capitalised words that follow M/s. */
function msSpans(text: string): Span[] {
  const pattern =
    /\bM\/[sS]\.?[ \t]*((?:\p{Lu}[\p{L}\p{M}\p{N}'’.&-]*|&)(?:[ \t]+(?:\p{Lu}[\p{L}\p{M}\p{N}'’.&-]*|&|and(?=[ \t]+\p{Lu})))*)/gu
  return Array.from(text.matchAll(pattern)).flatMap(match => {
    const value = match[1] ?? ''
    const from = match.index + match[0].length - value.length
    const [start, end] = trimRange(text, from, from + value.length)
    return end - start >= 3 ? [span(start, end, 'NAME', 'possible')] : []
  })
}

const LOOKS_LIKE_LABEL = /^[^:\r\n]{1,40}:|^\s*(?:FORM\b|GSTIN\b|PAN\b|Dear\b|Sir\b|Subject\b)/i
const STOP_ADDRESS_LINE =
  /^\s*(?:Tax\b|Interest\b|Penalty\b|Total\b|Reply\b|Section\b|Rule\b|Due\b|Deadline\b|Amount\b|Demand\b|GSTIN\b|PAN\b|Date\b|Dated\b|Reference\b|Ref\.?\b|Phone\b|Mobile\b|Email\b|E-mail\b)/i
const INSTRUCTION_LINE =
  /^\s*(?:The\s+(?:department|proper\s+officer|officer|revenue|authority|taxpayer|noticee|appellant|assessee|deadline|due\s+date|payment|hearing|appeal|reply|above|following|said|amount|tax)\b|You\b|Your\b|We\b|It\b|This\b|Please\b|Kindly\b|Notice\b|Under\b|Whereas\b|As\b|In\b|Subject\b|Dear\b|Sir\b|Madam\b|Reply\b|Submit\b|Furnish\b|Show\s+cause\b|Pay\b|However\b|Although\b|Fraud\b|Alleged\b|Proceedings\b|No\s+fraud\b)/i
const PROSE_CLAUSE =
  /\b(?:is|are|was|were|has|have|had|shall|will|must|should|can|could|may|alleged|alleges|found|denied|claimed|required|directed|requested|submitted|furnished|paid|made|issued|extended|postponed|revised)\b/i
const ADDRESS_CONTINUATION =
  /(?:\b\d{6}\b|\b(?:Behind|Near|Opp(?:osite)?|Adjacent|Beside|Flat|Plot|House|H\.?\s*No|Door|Floor|Block|Sector|Phase|Tower|Towers|Apartment|Apartments|Complex|Residency|Heights|Plaza|Street|St\.?|Road|Rd\.?|Lane|Marg|Nagar|Colony|Vihar|Enclave|Industrial|Area|Estate|District|Dist\.?|Taluka|Tehsil|Village|Post|P\.?O\.?)\b)/i
const ADDRESS_PROPER_MARKET = /\b[A-Z][a-z]+ Market\b/

function matchesAddressCue(trimmed: string): boolean {
  return ADDRESS_CONTINUATION.test(trimmed) || ADDRESS_PROPER_MARKET.test(trimmed)
}

const MIXED_SENTENCE_SPLIT =
  /[.;][ \t]+(?=(?:The|You|Your|We|It|This|Please|Kindly|Notice|Under|Whereas|Reply|Submit|Furnish|Show\s+cause|Pay|However|Although|Fraud|Tax|Interest|Penalty|Total|Due|Deadline|Section|Rule|Date|Dated)\b)/i

function splitMixedAddressLine(raw: string): string {
  const m = MIXED_SENTENCE_SPLIT.exec(raw)
  return m ? raw.slice(0, m.index) : raw
}

function isProseSentence(trimmed: string): boolean {
  if (PROSE_CLAUSE.test(trimmed)) return true
  if (trimmed.endsWith('.') && !/\b\d{6}\b/.test(trimmed)) return true
  return false
}

function isLikelyAddressLine(trimmed: string): boolean {
  if (!trimmed || LOOKS_LIKE_LABEL.test(trimmed) || STOP_ADDRESS_LINE.test(trimmed)) return false
  if (INSTRUCTION_LINE.test(trimmed) || isProseSentence(trimmed)) return false
  if (matchesAddressCue(trimmed)) return true
  return /^\d+[\s,/]+[A-Z]/.test(trimmed) || trimmed.includes(',')
}

/** Bounded lookahead: accepts building/locality lines if a subsequent line (within 3 lines) anchors the address. */
function hasAddressAnchorAhead(text: string, from: number, maxLookahead = 3): boolean {
  let cursor = from
  for (let i = 0; i < maxLookahead && cursor < text.length; i++) {
    const end = fieldEnd(text, cursor)
    const raw = splitMixedAddressLine(text.slice(cursor, end))
    const trimmed = raw.trim()
    if (!trimmed || LOOKS_LIKE_LABEL.test(raw) || STOP_ADDRESS_LINE.test(raw)) return false
    if (INSTRUCTION_LINE.test(trimmed) || isProseSentence(trimmed)) return false
    if (/\b\d{6}\b/.test(trimmed) || matchesAddressCue(trimmed)) return true
    if (end !== lineEnd(text, cursor)) return false
    cursor = end + 1
  }
  return false
}

function shouldKeepRecipientLine(
  text: string,
  from: number,
  part: string,
  isAddress: boolean
): boolean {
  const trimmed = part.trim()
  if (!trimmed || LOOKS_LIKE_LABEL.test(part) || STOP_ADDRESS_LINE.test(part)) return false
  if (!isAddress) return true
  if (INSTRUCTION_LINE.test(trimmed) || isProseSentence(trimmed)) return false
  return isLikelyAddressLine(trimmed) || hasAddressAnchorAhead(text, from)
}

/** Recipient "To," blocks: first line is NAME, subsequent lines with address cues are ADDRESS. */
function recipientBlockSpans(text: string): Span[] {
  const out: Span[] = []
  const pattern = /(?:^|\n)[ \t]*To[ \t]*[,:][ \t]*\r?\n/gi
  for (const match of text.matchAll(pattern)) {
    let from = match.index + match[0].length
    for (let lineIdx = 0; from < text.length && lineIdx < 5; lineIdx++) {
      const end = fieldEnd(text, from)
      const fullRaw = text.slice(from, end)
      const part = lineIdx > 0 ? splitMixedAddressLine(fullRaw) : fullRaw
      if (!shouldKeepRecipientLine(text, from, part, lineIdx > 0)) break
      const [a, b] = trimRange(text, from, from + part.length)
      if (b - a >= 2) out.push(span(a, b, lineIdx === 0 ? 'NAME' : 'ADDRESS', 'likely'))
      if (part.length !== fullRaw.length || end !== lineEnd(text, from)) break
      from = end + 1
    }
  }
  return out
}

/** An address may continue onto further lines while comma-terminated or matching address cues. */
function addressEnd(text: string, from: number): number {
  let end = fieldEnd(text, from)
  for (let extra = 0; extra < 4 && end === lineEnd(text, from) && end < text.length; extra++) {
    const line = text.slice(from, end).trimEnd()
    const next = text.slice(end + 1, fieldEnd(text, end + 1))
    const nextPart = splitMixedAddressLine(next)
    const nextTrimmed = nextPart.trim()
    if (!nextTrimmed || LOOKS_LIKE_LABEL.test(next) || STOP_ADDRESS_LINE.test(next)) break
    if (INSTRUCTION_LINE.test(nextTrimmed) || isProseSentence(nextTrimmed)) break
    if (!line.endsWith(',') && !matchesAddressCue(nextTrimmed)) break
    from = end + 1
    end = from + nextPart.length
    if (nextPart.length !== next.length) break
  }
  return end
}

/** One span per address line, so line breaks stay visible in the masked notice. */
function addressSpans(text: string): Span[] {
  const out: Span[] = []
  for (const match of text.matchAll(labelRegex(ADDRESS_LABELS))) {
    let from = match.index + match[0].length
    const stop = addressEnd(text, from)
    while (from < stop) {
      const end = Math.min(lineEnd(text, from), stop)
      const [a, b] = trimRange(text, from, end)
      if (b - a >= 3) out.push(span(a, b, 'ADDRESS', 'likely'))
      from = end + 1
    }
  }
  return out
}

function tokenSpans(text: string, labels: string[], token: RegExp, category: Category): Span[] {
  const out: Span[] = []
  const separator = '[ \\t]*(?:[:：=#.–—\\|-][ \\t]*)?'
  for (const match of text.matchAll(labelRegex(labels, separator))) {
    const from = match.index + match[0].length
    const found = token.exec(text.slice(from, lineEnd(text, from)))
    if (!found) continue
    const [start, end] = trimRange(text, from, from + found[0].length)
    if (/\d/.test(text.slice(start, end))) out.push(span(start, end, category, 'likely'))
  }
  return out
}

export function labelledSpans(text: string): Span[] {
  return [
    ...nameSpans(text, NAME_LABELS, 'likely'),
    ...nameSpans(text, WEAK_NAME_LABELS, 'possible'),
    ...colonlessNameSpans(text),
    ...honorificNameSpans(text),
    ...issuedBySpans(text),
    ...closingNameSpans(text),
    ...salutationNameSpans(text),
    ...recipientBlockSpans(text),
    ...msSpans(text),
    ...addressSpans(text),
    ...tokenSpans(
      text,
      REFERENCE_LABELS,
      /^[\p{L}\p{N}][\p{L}\p{M}\p{N}/\\_.-]{5,39}/u,
      'REFERENCE'
    ),
    ...tokenSpans(
      text,
      BANK_LABELS,
      /^(?:[A-Z]{4}0[A-Z0-9]{6}|[\dX*](?:[ -]?[\dX*]){7,21})/i,
      'BANK'
    ),
    ...tokenSpans(text, PHONE_LABELS, /^\+?\(?\d(?:[ ()-]{0,2}\d){7,13}/, 'PHONE'),
  ]
}
