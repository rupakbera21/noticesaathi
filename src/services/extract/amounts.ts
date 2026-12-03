import type { RuleBasedExtractionResult } from './ruleBasedExtract'

// Match labels separately from values so long whitespace runs are scanned once.
const LABELS = {
  taxDemand: /\b(?:tax|CGST[ \t]*\+[ \t]*SGST)\b/gi,
  interestDemand: /\binterest\b/gi,
  penaltyDemand: /\bpenalty\b/gi,
  otherDemand: /\b(?:other[ \t]+(?:demand|fees?)|late[ \t]+fee)\b/gi,
  totalStatedDemand: /\b(?:total|grand[ \t]+total)\b/gi,
}
const UNCLEAR_LABELS = {
  taxDemand: /\btax(?: demand)?\s*:/i,
  interestDemand: /\binterest\s*:/i,
  penaltyDemand: /\bpenalty\s*:/i,
  otherDemand: /\b(?:late fee|other demand)\s*:/i,
  totalStatedDemand: /\btotal(?: stated demand)?\s*:/i,
}
type AmountKey = keyof typeof LABELS

function skipWhitespace(text: string, start: number) {
  let index = start
  while (index < text.length && /\s/.test(text[index]!)) index++
  return index
}

function consumeWord(text: string, index: number, pattern: RegExp) {
  const match = pattern.exec(text.slice(index))
  return match ? index + match[0].length : index
}

function afterQualifier(text: string, start: number, key: AmountKey): number | null {
  let index = skipWhitespace(text, start)
  if (key === 'taxDemand' && /^period\b/i.test(text.slice(index))) return null
  if (key === 'totalStatedDemand') {
    index = skipWhitespace(text, consumeWord(text, index, /^stated\b/i))
  }
  if (key === 'interestDemand' || key === 'penaltyDemand') {
    const end = consumeWord(
      text,
      index,
      /^under\s+sec(?:tion)?\.?\s*\d{1,3}[a-z]?(?:\([0-9a-z]+\))*(?![a-z0-9])/i
    )
    if (end !== index) index = skipWhitespace(text, end)
  }
  return skipWhitespace(text, consumeWord(text, index, /^(?:demand|due|amount|payable)\b/i))
}

function readAmount(text: string, index: number) {
  const match = /^(?:nil\b|zero\b|[\d,]+(?:\.\d{1,2})?)/i.exec(text.slice(index))
  if (!match) return null
  const end = index + match[0].length
  const followedByDigits =
    /\d/.test(text[end] ?? '') || (/[.,]/.test(text[end] ?? '') && /\d/.test(text[end + 1] ?? ''))
  if (followedByDigits) return null
  const value = /^(?:nil|zero)$/i.test(match[0]) ? 0 : Number.parseFloat(match[0].replace(/,/g, ''))
  return Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER / 100 ? { value, end } : null
}

function valueAfterLabel(text: string, start: number, key: AmountKey) {
  let index = afterQualifier(text, start, key)
  if (index === null) return null
  if (text[index] === ':' || text[index] === '=') index = skipWhitespace(text, index + 1)
  if (text[index] === '₹') index = skipWhitespace(text, index + 1)
  const currencyEnd = consumeWord(text, index, /^rs\.?/i)
  if (currencyEnd !== index) index = skipWhitespace(text, currencyEnd)
  return readAmount(text, index)
}

export function detectAmounts(text: string) {
  const sources: RuleBasedExtractionResult['sources'] = {}
  function read(key: AmountKey) {
    const found: Array<{ value: number; phrase: string }> = []
    for (const match of text.matchAll(LABELS[key])) {
      const parsed = valueAfterLabel(text, match.index! + match[0].length, key)
      if (parsed) found.push({ value: parsed.value, phrase: text.slice(match.index!, parsed.end) })
    }
    const first = found[0]
    const certain = first && found.every(item => item.value === first.value)
    sources[key] = {
      status: certain ? 'stated' : first || UNCLEAR_LABELS[key].test(text) ? 'uncertain' : 'absent',
      phrase: first?.phrase.slice(0, 256) ?? '',
    }
    return certain ? first.value : null
  }
  return {
    sources,
    detectedTaxAmount: read('taxDemand'),
    detectedInterestAmount: read('interestDemand'),
    detectedPenaltyAmount: read('penaltyDemand'),
    detectedOtherAmount: read('otherDemand'),
    detectedTotalAmount: read('totalStatedDemand'),
  }
}
