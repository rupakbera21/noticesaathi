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

const SEPARATOR = '[ \\t]*(?::|：|=|[ \\t][-–—])[ \\t]*'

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

const LOOKS_LIKE_LABEL = /^[^:\n]{1,40}:|^\s*(?:FORM\b|GSTIN\b|PAN\b|Dear\b|Sir\b|Subject\b)/i

/** An address may continue onto further lines while each line ends with a comma. */
function addressEnd(text: string, from: number): number {
  let end = fieldEnd(text, from)
  for (let extra = 0; extra < 3 && end === lineEnd(text, from) && end < text.length; extra++) {
    const line = text.slice(from, end).trimEnd()
    const next = text.slice(end + 1, fieldEnd(text, end + 1))
    if ((line && !line.endsWith(',')) || !next.trim() || LOOKS_LIKE_LABEL.test(next)) break
    from = end + 1
    end = fieldEnd(text, from)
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
  const separator = '[ \\t]*(?:[:：=#.–—-][ \\t]*)?'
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
