import { labelledSpans } from './labelled'
import {
  EMAIL_PATTERN,
  GSTIN_PATTERN,
  INTL_PHONE_PATTERN,
  NOT_PHONE_CONTEXT,
  PAN_PATTERN,
  PHONE_PATTERN,
  SPACED_PAN_PATTERN,
  STD_PHONE_PATTERN,
} from './patterns'
import { Category, Span } from './types'

/** Maps Devanagari and Bengali digits to ASCII one-for-one, so offsets are unchanged. */
export function toAsciiDigits(text: string): string {
  return text.replace(/[०-९০-৯]/g, digit => {
    const code = digit.charCodeAt(0)
    return String(code - (code >= 0x09e6 ? 0x09e6 : 0x0966))
  })
}

function matches(text: string, pattern: RegExp, category: Category): Span[] {
  return Array.from(text.matchAll(pattern), m => ({
    start: m.index,
    end: m.index + m[0].length,
    category,
    confidence: 'likely' as const,
  }))
}

function phoneSpans(text: string): Span[] {
  const mobile = matches(text, PHONE_PATTERN, 'PHONE').flatMap(found => {
    if (text.charAt(found.start) === '+' || text.charAt(found.start) === '(') return [found]
    const before = text.slice(Math.max(0, found.start - 32), found.start)
    if (NOT_PHONE_CONTEXT.test(before)) return []
    return [{ ...found, confidence: 'possible' as const }]
  })
  const std = matches(text, STD_PHONE_PATTERN, 'PHONE')
  const intl = matches(text, INTL_PHONE_PATTERN, 'PHONE').filter(found => {
    const digits = text.slice(found.start, found.end).replace(/\D/g, '')
    if (digits.length < 8 || digits.length > 15) return false
    const before = text.slice(Math.max(0, found.start - 32), found.start)
    return !NOT_PHONE_CONTEXT.test(before)
  })
  return [...mobile, ...std, ...intl]
}

/**
 * Local, deterministic suggestions. Makes no network calls. These are privacy
 * suggestions, not proof that a value is valid, and they can miss details.
 * Spans may overlap; `buildMask` resolves that.
 */
export function detectIdentifiers(source: string): Span[] {
  const text = toAsciiDigits(source)
  return [
    ...matches(text, GSTIN_PATTERN, 'GSTIN'),
    ...matches(text, EMAIL_PATTERN, 'EMAIL'),
    ...matches(text, PAN_PATTERN, 'PAN'),
    ...matches(text, SPACED_PAN_PATTERN, 'PAN'),
    ...phoneSpans(text),
    ...labelledSpans(text),
  ]
}
