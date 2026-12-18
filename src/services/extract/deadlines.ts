import { parseDateIST } from '../../domain/dates'

const DATE_LIT =
  '(?:\\d{4}[/-]\\d{1,2}[/-]\\d{1,2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{4}|\\d{1,2}\\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+\\d{4})'

const REPLY_WINDOW_REGEX =
  /\b(?:within(?:\s+(?:a|the)\s+period\s+of)?|period\s+of)\s+(\d{1,2}|thirty|fifteen)\s+days\b/gi
const RESPONSE_ACTION =
  /\b(?:reply|respond|show\s+cause|(?:furnish|submit|file|provide)\s+(?:(?:an?|the|your|said|such|written|formal|final|preliminary|detailed|complete)\s+)*(?:explanation|response|reply|submission|return))\b/i
const NON_REPLY_ACTION = /\b(?:pay|payment|deposit|remit|hearing|appeal)\b/i
const NON_REPLY_EXT_SUBJECT =
  /\b(?:payment|pay|tax|deposit|hearing|personal\s+hearing|appeal|return|filing|challan)\b/i
const OBLIGATION_CONJUNCTION =
  /\s+\b(?:and|while|whereas)\b(?=\s+(?:the\s+)?(?:payment|pay|hearing|personal\s+hearing|appeal|return|filing|challan|reply|response|show\s+cause)\b)/i
const NEWLINE_OBLIGATION_SPLIT =
  /\r?\n(?=\s*(?:\r?\n|(?:FORM\b|Notice\s+Date\b|Date\s+of\b|Reply\b|Payment\b|The\s+(?:payment|appeal|hearing|reply)\b|Tax\b|Interest\b|Penalty\b|Total\b|Subject\b|Dear\b|To\b)))/i
const WINDOW_END = new RegExp(
  `[;!?,]|\\.(?=\\s|$)|(?<=[.!?;,])\\s*\\r?\\n|${NEWLINE_OBLIGATION_SPLIT.source}|${OBLIGATION_CONJUNCTION.source}`,
  'i'
)

/** Extracts the clause immediately surrounding [start, end), tolerating soft line wraps while splitting on sentence/comma/obligation boundaries. */
function surroundingClause(text: string, start: number, end: number): string {
  const beforeSlice = text.slice(Math.max(0, start - 160), start)
  const beforeClause = beforeSlice.split(WINDOW_END).at(-1) ?? ''
  const afterSlice = text.slice(end, Math.min(text.length, end + 120))
  const afterClause = afterSlice.split(WINDOW_END)[0] ?? ''
  return `${beforeClause}${text.slice(start, end)}${afterClause}`
}

function toIsoKey(raw: string): string | null {
  try {
    const dt = parseDateIST(raw)
    const y = dt.getUTCFullYear()
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
    const d = String(dt.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  } catch {
    return null
  }
}

function selectReplyWindow(text: string): {
  window?: { days: number; phrase: string; anchor: 'receipt' | 'issue' | 'none' }
  hasConflict: boolean
} {
  const matches = Array.from(text.matchAll(REPLY_WINDOW_REGEX))
  const windows = matches.map((match, index) => {
    const start = match.index!
    const end = start + match[0].length
    const previous = matches[index - 1]
    const contextStart = previous ? previous.index! + previous[0].length : 0
    const clause = text.slice(contextStart, start).split(WINDOW_END).at(-1) ?? ''
    const nextStart = matches[index + 1]?.index ?? text.length
    const suffix = text.slice(end, Math.min(end + 120, nextStart)).split(WINDOW_END)[0]!
    const anchorMatch = suffix.match(
      /^\s+(?:of|from)\s+(?:the\s+)?(?:date\s+of\s+(?:(?:this|the)\s+)?notice|issue date|date of issue|(?:date\s+of\s+)?(?:receipt|service))\b/i
    )
    const phrase = (match[0] + (anchorMatch?.[0] ?? '')).trim()
    const count = match[1]!.toLowerCase()
    const days = count === 'thirty' ? 30 : count === 'fifteen' ? 15 : Number(count)
    const anchor: 'receipt' | 'issue' | 'none' = /\b(?:receipt|service)\b/i.test(phrase)
      ? 'receipt'
      : /\b(?:notice|issue)\b/i.test(phrase)
        ? 'issue'
        : 'none'
    const isNonReplyOnly = NON_REPLY_ACTION.test(clause) && !RESPONSE_ACTION.test(clause)
    return { days, phrase, anchor, response: RESPONSE_ACTION.test(clause), isNonReplyOnly }
  })

  const eligible = windows.filter(w => !w.isNonReplyOnly)
  const candidates = eligible.some(w => w.response) ? eligible.filter(w => w.response) : eligible
  if (candidates.length === 0) return { hasConflict: false }

  const unique = new Map<string, (typeof candidates)[0]>()
  for (const w of candidates) {
    const key = `${w.days}:${w.anchor}`
    if (!unique.has(key)) unique.set(key, w)
  }
  if (unique.size > 1) return { hasConflict: true }
  return { window: Array.from(unique.values())[0], hasConflict: false }
}

function collectDirectMatches(text: string) {
  const directPattern = new RegExp(
    `(?:reply\\s+(?:(?:on\\s+or\\s+)?before|by)|reply\\s+deadline|reply\\s+due\\s+date|furnish\\s+(?:your\\s+)?(?:explanation|reply|response|submission)\\s+(?:on\\s+or\\s+)?by|submit\\s+(?:your\\s+)?(?:reply|response|explanation)\\s+(?:on\\s+or\\s+)?(?:by|before)|response\\s+due\\s+(?:on\\s+or\\s+)?(?:by|before)|last\\s+date\\s+(?:for|to)\\s+(?:reply|submission|response)|show\\s+cause\\s+(?:on\\s+or\\s+)?by)[\\s:,-]+(${DATE_LIT})(?!\\d)`,
    'gi'
  )
  const out: Array<{ raw: string; phrase: string; iso: string | null; isExtension: boolean }> = []
  for (const m of text.matchAll(directPattern)) {
    const idx = m.index!
    const prefix = text.slice(Math.max(0, idx - 32), idx)
    const suffix = text.slice(idx + m[0].length, Math.min(text.length, idx + m[0].length + 60))
    const superseded =
      /\b(?:previous|earlier|original|erstwhile)\s*$/i.test(prefix) ||
      /^\s*(?:is|was|has\s+been)\s+(?:hereby\s+)?(?:extended|revised|superseded|postponed|rescheduled)\s+(?:to|till|until)\b/i.test(
        suffix
      )
    if (!superseded) {
      out.push({ raw: m[1]!, phrase: m[0].trim(), iso: toIsoKey(m[1]!), isExtension: false })
    }
  }
  return out
}

function collectReplyExtensions(text: string) {
  const extensionPattern = new RegExp(
    `(?:previous|earlier|original)?\\s*(?:reply\\s+)?(?:deadline|due\\s+date)(?:\\s+of\\s+(${DATE_LIT}))?\\s+(?:is|was|has\\s+been)\\s+(?:hereby\\s+)?(?:extended|revised|corrected|postponed|rescheduled)\\s+(?:to|till|until)\\s+(${DATE_LIT})(?!\\d)`,
    'gi'
  )
  const out: Array<{
    raw: string
    phrase: string
    iso: string | null
    isExtension: boolean
    supersededIso: string | null
  }> = []
  for (const m of text.matchAll(extensionPattern)) {
    const start = m.index!
    const end = start + m[0].length
    const clause = surroundingClause(text, start, end)
    if (NON_REPLY_EXT_SUBJECT.test(clause) && !/\breply\b/i.test(clause)) continue
    const supersededIso = m[1] ? toIsoKey(m[1]) : null
    out.push({
      raw: m[2]!,
      phrase: m[0].trim(),
      iso: toIsoKey(m[2]!),
      isExtension: true,
      supersededIso,
    })
  }
  return out
}

function summarizeExplicitCandidates(
  active: Array<{ raw: string; phrase: string; iso: string | null }>
) {
  const hasInvalid = active.some(c => c.iso === null)
  const uniqueValid = new Map<string, { raw: string; phrase: string }>()
  for (const c of active) {
    if (c.iso && !uniqueValid.has(c.iso)) uniqueValid.set(c.iso, { raw: c.raw, phrase: c.phrase })
  }
  const hasConflict = uniqueValid.size > 1
  const single =
    !hasConflict && !hasInvalid && uniqueValid.size === 1
      ? Array.from(uniqueValid.values())[0]
      : undefined
  return {
    detectedExplicitDeadline: single?.raw ?? null,
    explicitPhrase: single?.phrase ?? (active.length === 1 ? active[0]!.phrase : null),
    hasExplicitConflict: hasConflict,
    hasInvalidDeadlineDate: hasInvalid,
  }
}

function extractExplicitReplyCandidates(text: string) {
  const extensions = collectReplyExtensions(text)
  if (extensions.length === 0) {
    return summarizeExplicitCandidates(collectDirectMatches(text))
  }
  const supersededIsos = new Set(
    extensions.map(e => e.supersededIso).filter((iso): iso is string => Boolean(iso))
  )
  const direct = collectDirectMatches(text).filter(d => !d.iso || !supersededIsos.has(d.iso))
  // If an extension has no explicit "of <date>" clause (e.g. "The reply deadline is hereby revised to 24/01/2026"),
  // it supersedes an earlier single direct deadline in the same notice.
  const hasBlanketRevision = extensions.some(e => e.supersededIso === null)
  const active = hasBlanketRevision && direct.length <= 1 ? extensions : [...extensions, ...direct]
  return summarizeExplicitCandidates(active)
}

function dedupeServiceDates(text: string) {
  const servicePattern = new RegExp(
    `(?:served on|date of service|service date)[\\s:]+(${DATE_LIT})(?!\\d)`,
    'gi'
  )
  const uniqueService = new Map<string, string>()
  for (const m of text.matchAll(servicePattern)) {
    const iso = toIsoKey(m[1]!)
    if (iso && !uniqueService.has(iso)) uniqueService.set(iso, m[1]!)
  }
  const hasServiceConflict = uniqueService.size > 1
  return {
    hasServiceConflict,
    detectedServiceDate:
      !hasServiceConflict && uniqueService.size === 1
        ? Array.from(uniqueService.values())[0]!
        : null,
  }
}

export function extractIssueDate(text: string): string | null {
  const pattern = new RegExp(
    `(?:^|\\n|\\|)\\s*(?:notice date|date of issue|dated|date)\\s*(?::|-|[ \\t]+)\\s*(${DATE_LIT})(?!\\d)`,
    'i'
  )
  return text.match(pattern)?.[1] ?? null
}

export function detectDates(text: string) {
  const allDatesRegex = new RegExp(`\\b${DATE_LIT}\\b`, 'gi')
  const detectedDates = Array.from(text.matchAll(allDatesRegex)).map(m => m[0])
  const { hasServiceConflict, detectedServiceDate } = dedupeServiceDates(text)
  const explicit = extractExplicitReplyCandidates(text)
  const { window, hasConflict: hasWindowConflict } = selectReplyWindow(text)

  const hasConflictingDeadlines =
    explicit.hasExplicitConflict || hasWindowConflict || hasServiceConflict
  const relativeDeadlinePhrase = window?.phrase ?? null
  const deadlinePhrase = explicit.explicitPhrase ?? relativeDeadlinePhrase

  return {
    replyDaysAllowed: hasWindowConflict ? null : (window?.days ?? null),
    deadlinePhrase,
    relativeDeadlinePhrase,
    issueDate: extractIssueDate(text),
    detectedDates,
    detectedServiceDate,
    detectedExplicitDeadline: explicit.detectedExplicitDeadline,
    isReceiptBased: /\b(?:receipt|service)\b/i.test(relativeDeadlinePhrase ?? deadlinePhrase ?? ''),
    hasConflictingDeadlines,
    hasInvalidDeadlineDate: explicit.hasInvalidDeadlineDate,
  }
}
