import { buildMask, findOccurrences, NO_CHOICES } from './mask'
import { Mapping } from './types'

const EXACT = /\[(?:GSTIN|PAN|EMAIL|PHONE|NAME|ADDRESS|REFERENCE|BANK|HIDDEN)_\d+\]/g
const LOOSE = /\[\s*(?:GSTIN|PAN|EMAIL|PHONE|NAME|ADDRESS|REFERENCE|BANK|HIDDEN)[\s_-]*\d+\s*\]/gi

/** Replaces only exact placeholders that this review generated. Anything else is left as written. */
export function restoreText(text: string, mapping: Mapping): string {
  return text.replace(EXACT, token => mapping.get(token) ?? token)
}

function walk<T>(value: T, change: (text: string) => string): T {
  if (typeof value === 'string') return change(value) as T
  if (Array.isArray(value)) return value.map(item => walk(item, change)) as T
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, walk(item, change)])
  ) as T
}

/** Returns a restored copy for on-screen use. The masked input is not modified. */
export function restoreDeep<T>(value: T, mapping: Mapping): T {
  return walk(value, text => restoreText(text, mapping))
}

/**
 * Placeholder-like tokens in model output that cannot be restored, for example
 * "[GSTIN 1]". Tokens already present in the approved text are the user's own.
 */
export function unresolvedPlaceholders(
  output: unknown,
  mapping: Mapping,
  approvedText: string
): string[] {
  const found = new Set<string>()
  walk(output, text => {
    for (const [token] of text.matchAll(LOOSE)) {
      if (!mapping.has(token) && !approvedText.includes(token)) found.add(token)
    }
    return text
  })
  return [...found].sort()
}

/** Swaps every already-hidden value back to its placeholder. */
function hideKnown(text: string, mapping: Mapping): string {
  const longestFirst = [...mapping].sort((a, b) => b[1].length - a[1].length)
  return longestFirst.reduce((current, [token, value]) => {
    const protectedTokens = [...current.matchAll(LOOSE)]
    const found = findOccurrences(current, value, !token.startsWith('[HIDDEN_')).filter(
      range =>
        !protectedTokens.some(m => {
          const start = m.index
          const end = start + m[0].length
          const overlaps = range.start < end && start < range.end
          // A larger known value can include a literal that looks like a placeholder.
          const contains =
            range.start <= start && end <= range.end && (range.start < start || end < range.end)
          return overlaps && !contains
        })
    )
    return found.reduceRight((out, r) => out.slice(0, r.start) + token + out.slice(r.end), current)
  }, text)
}

/**
 * Masks free text typed after the review (draft-reply notes). Values hidden in the
 * notice reuse their placeholders; newly detected ones get unused numbers. Values the
 * user chose to show in the notice stay shown.
 */
export function maskNotes(
  notes: string,
  mapping: Mapping,
  revealed: ReadonlySet<string>,
  approvedText: string
): { text: string; mapping: Mapping } {
  const known = hideKnown(notes, mapping)
  const inUse = [...mapping.keys(), ...(approvedText.match(LOOSE) ?? [])]
  const result = buildMask(known, { ...NO_CHOICES, revealed }, inUse)
  return { text: result.maskedText, mapping: new Map([...mapping, ...result.mapping]) }
}
