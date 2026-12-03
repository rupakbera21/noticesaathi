import type { RuleBasedExtractionResult } from './ruleBasedExtract'
const TAX_AMOUNT_REGEX =
  /(?:Tax\s*(?:Demand|Due|Amount|Payable)?|CGST\s*\+\s*SGST)(?!\s*period)\s*[:=]?\s*₹?[\s]*(?:Rs\.?[\s]*)?(nil|zero|[\d,]+(?:\.\d{1,2})?)(?!\d|[.,]\d)/i
const INTEREST_AMOUNT_REGEX =
  /Interest(?:\s*(?:under\s+Sec(?:tion)?\s*\d{1,3}|Demand|Due|Amount))*\s*[:=]?\s*₹?[\s]*(?:Rs\.?[\s]*)?(nil|zero|[\d,]+(?:\.\d{1,2})?)(?!\d|[.,]\d)/i
const PENALTY_AMOUNT_REGEX =
  /Penalty(?:\s*(?:under\s+Sec(?:tion)?\s*\d{1,3}|Demand|Due|Amount))*\s*[:=]?\s*₹?[\s]*(?:Rs\.?[\s]*)?(nil|zero|[\d,]+(?:\.\d{1,2})?)(?!\d|[.,]\d)/i
const TOTAL_AMOUNT_REGEX =
  /(?:Total\s*(?:Stated\s*)?(?:Demand|Amount|Due|Payable)?|Grand\s*Total)\s*[:=]?\s*₹?[\s]*(?:Rs\.?[\s]*)?(nil|zero|[\d,]+(?:\.\d{1,2})?)(?!\d|[.,]\d)/i

function parseAmount(matchStr: string | undefined): number | null {
  if (!matchStr) return null
  if (/^(nil|zero)$/i.test(matchStr)) return 0
  const clean = matchStr.replace(/,/g, '').trim()
  const val = parseFloat(clean)
  return Number.isFinite(val) && val <= Number.MAX_SAFE_INTEGER / 100 ? val : null
}

export function detectAmounts(text: string) {
  const otherPattern =
    /(?:other (?:demand|fees?)|late fee)\s*[:=]\s*(?:₹|Rs\.?)?\s*(nil|zero|[\d,]+(?:\.\d{1,2})?)(?!\d|[.,]\d)/i
  const sources: RuleBasedExtractionResult['sources'] = {}
  function read(key: string, pattern: RegExp, label: RegExp) {
    const matches = Array.from(text.matchAll(new RegExp(pattern.source, 'gi')))
    const first = matches[0],
      value = parseAmount(first?.[1])
    const certain = value !== null && matches.every(m => parseAmount(m[1]) === value)
    sources[key] = {
      status: certain ? 'stated' : first || label.test(text) ? 'uncertain' : 'absent',
      phrase: first?.[0].slice(0, 256) ?? '',
    }
    return certain ? value : null
  }
  return {
    sources,
    detectedTaxAmount: read('taxDemand', TAX_AMOUNT_REGEX, /\btax(?: demand)?\s*:/i),
    detectedInterestAmount: read('interestDemand', INTEREST_AMOUNT_REGEX, /\binterest\s*:/i),
    detectedPenaltyAmount: read('penaltyDemand', PENALTY_AMOUNT_REGEX, /\bpenalty\s*:/i),
    detectedOtherAmount: read('otherDemand', otherPattern, /\b(?:late fee|other demand)\s*:/i),
    detectedTotalAmount: read(
      'totalStatedDemand',
      TOTAL_AMOUNT_REGEX,
      /\btotal(?: stated demand)?\s*:/i
    ),
  }
}
