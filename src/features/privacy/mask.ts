import { detectIdentifiers, toAsciiDigits } from './detect'
import { trimRange } from './labelled'
import { CATEGORY_RANK } from './patterns'
import { Category, MaskResult, MaskSpan, ReviewChoices, Span } from './types'

type Candidate = Span & { manualPhrase: string | null }

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Every place a value occurs, ignoring case and differences in whitespace. */
export function findOccurrences(
  text: string,
  value: string,
  wholeWord: boolean,
  overlapping = false
) {
  const body = value.trim().split(/\s+/).map(escapeRegex).join('\\s+')
  if (!body) return []
  const edge = '[\\p{L}\\p{M}\\p{N}]'
  const pattern = wholeWord ? `(?<!${edge})${body}(?!${edge})` : body
  const matches = new RegExp(overlapping ? '(?=(' + pattern + '))' : pattern, 'giu')
  return Array.from(text.matchAll(matches), m => ({
    start: m.index,
    end: m.index + (m[1] ?? m[0]).length,
  }))
}

/** A value found once with context (for example after a label) is hidden everywhere it repeats. */
function propagate(source: string, spans: Span[]): Candidate[] {
  const seen = new Set<string>()
  return spans.flatMap(found => {
    const value = source.slice(found.start, found.end)
    const id = `${found.category}:${value.toLowerCase()}`
    const own = { ...found, manualPhrase: null }
    if (seen.has(id) || value.length < 4) return [own]
    seen.add(id)
    const repeats = findOccurrences(source, value, true).map(range => ({ ...own, ...range }))
    return [own, ...repeats]
  })
}

function manualCandidates(source: string, phrases: readonly string[]): Candidate[] {
  return phrases.flatMap(phrase =>
    findOccurrences(source, phrase, false).map(range => ({
      ...range,
      category: 'HIDDEN' as const,
      confidence: 'likely' as const,
      manualPhrase: phrase,
    }))
  )
}

/** The parts of a candidate not already claimed by a higher-priority span. */
function remainder(source: string, candidate: Candidate, claimed: Candidate[]): Candidate[] {
  let parts: Array<[number, number]> = [[candidate.start, candidate.end]]
  for (const other of claimed) {
    parts = parts.flatMap(([a, b]): Array<[number, number]> => {
      if (other.end <= a || other.start >= b) return [[a, b]]
      const left: Array<[number, number]> = other.start > a ? [[a, other.start]] : []
      return other.end < b ? [...left, [other.end, b]] : left
    })
  }
  return parts.flatMap(([a, b]) => {
    if (a === candidate.start && b === candidate.end) return [candidate]
    const [start, end] = trimRange(source, a, b)
    const useful = /[\p{L}\p{M}\p{N}]/u.test(source.slice(start, end))
    return useful ? [{ ...candidate, start, end }] : []
  })
}

const isBroad = (c: Candidate) => c.category === 'NAME' || c.category === 'ADDRESS'

/**
 * Deterministic overlap handling: user phrases first, then specific identifiers
 * (longest first, so GSTIN beats its embedded PAN), then names and addresses.
 */
function resolveOverlaps(
  source: string,
  candidates: Candidate[],
  protectedRanges: Candidate[]
): Candidate[] {
  const tier = (c: Candidate) => (c.manualPhrase !== null ? 0 : isBroad(c) ? 2 : 1)
  const ordered = [...candidates].sort(
    (a, b) =>
      tier(a) - tier(b) ||
      b.end - b.start - (a.end - a.start) ||
      CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category] ||
      Number(a.confidence === 'possible') - Number(b.confidence === 'possible') ||
      a.start - b.start
  )
  const claimed: Candidate[] = [...protectedRanges]
  for (const candidate of ordered) claimed.push(...remainder(source, candidate, claimed))
  return claimed.slice(protectedRanges.length).sort((a, b) => a.start - b.start)
}

export function spanKey(category: Category, value: string): string {
  const folded = value.replace(/\s+/g, ' ').toUpperCase()
  if (category !== 'PHONE') return `${category}:${folded}`
  const ascii = toAsciiDigits(folded)
  const digits = ascii.replace(/\D/g, '')
  const international = /^[ (]*\+/.test(ascii)
  // Normalize the Indian mobile forms supported by PHONE_PATTERN.
  const bareIndian = !international && /^(?:0|91)?[6-9]\d{9}$/.test(digits)
  const internationalIndian = /^91[6-9]\d{9}$/.test(digits)
  const key =
    bareIndian || internationalIndian ? digits.slice(-10) : (international ? '+' : '') + digits
  return category + ':' + key
}

/** Numbers placeholders per category, skipping any token the user's own text already contains. */
function allocator(source: string) {
  const upper = source.toUpperCase()
  const last = new Map<Category, number>()
  return (category: Category) => {
    let n = last.get(category) ?? 0
    do n++
    while (upper.includes(`[${category}_${n}]`))
    last.set(category, n)
    return `[${category}_${n}]`
  }
}

function assignPlaceholders(
  source: string,
  found: Candidate[],
  choices: ReviewChoices,
  reserved: string
) {
  const next = allocator(`${source} ${reserved}`)
  const placeholders = new Map<string, string>()
  const keyed = found.map(c => {
    const value = source.slice(c.start, c.end)
    return { ...c, value, key: spanKey(c.category, value) }
  })
  // Automatic suggestions are numbered first, so adding a manual phrase never renumbers them.
  const order = [...keyed].sort(
    (a, b) => Number(a.manualPhrase !== null) - Number(b.manualPhrase !== null)
  )
  for (const item of order) {
    if (!placeholders.has(item.key)) placeholders.set(item.key, next(item.category))
  }
  return keyed.map((item): MaskSpan => ({
    ...item,
    placeholder: placeholders.get(item.key) as string,
    masked: item.manualPhrase !== null || !choices.revealed.has(item.key),
  }))
}

export const NO_CHOICES: ReviewChoices = { revealed: new Set(), phrases: [] }

/** Placeholders from an earlier review that later text may already contain. */
function tokenRanges(source: string, tokens: Iterable<string>): Candidate[] {
  return Array.from(tokens).flatMap(token =>
    findOccurrences(source, token, false).map(range => ({
      ...range,
      category: 'HIDDEN' as const,
      confidence: 'likely' as const,
      manualPhrase: null,
    }))
  )
}

/** Builds the masked notice from the unchanged source. The source is never edited in place. */
export function buildMask(
  source: string,
  choices: ReviewChoices = NO_CHOICES,
  existing: readonly string[] = []
): MaskResult {
  const candidates = [
    ...manualCandidates(source, choices.phrases),
    ...propagate(source, detectIdentifiers(source)),
  ]
  const found = resolveOverlaps(source, candidates, tokenRanges(source, existing))
  const spans = assignPlaceholders(source, found, choices, existing.join(' '))
  const mapping = new Map<string, string>()
  let maskedText = ''
  let cursor = 0
  for (const item of spans.filter(s => s.masked)) {
    maskedText += source.slice(cursor, item.start) + item.placeholder
    cursor = item.end
    if (!mapping.has(item.placeholder)) mapping.set(item.placeholder, item.value)
  }
  maskedText += source.slice(cursor)
  return { spans, maskedText, mapping, hiddenCount: spans.filter(s => s.masked).length }
}
