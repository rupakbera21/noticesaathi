import type { NarrationLanguage } from './types'
export type { NarrationLanguage }

const PLACEHOLDER_LABELS: Record<NarrationLanguage, Record<string, string> & { DEFAULT: string }> =
  {
    en: {
      GSTIN: 'GSTIN hidden',
      PAN: 'PAN hidden',
      NAME: 'name hidden',
      TAXPAYER: 'taxpayer name hidden',
      ADDRESS: 'address hidden',
      PHONE: 'phone number hidden',
      MOBILE: 'phone number hidden',
      EMAIL: 'email hidden',
      DIN: 'DIN hidden',
      DEFAULT: 'personal detail hidden',
    },
    hi: {
      GSTIN: 'G S T I N छिपाया गया है',
      PAN: 'P A N छिपाया गया है',
      NAME: 'नाम छिपाया गया है',
      TAXPAYER: 'करदाता का नाम छिपाया गया है',
      ADDRESS: 'पता छिपाया गया है',
      PHONE: 'फ़ोन नंबर छिपाया गया है',
      MOBILE: 'फ़ोन नंबर छिपाया गया है',
      EMAIL: 'ईमेल छिपाया गया है',
      DIN: 'D I N छिपाया गया है',
      DEFAULT: 'व्यक्तिगत विवरण छिपाया गया है',
    },
    bn: {
      GSTIN: 'G S T I N গোপন করা হয়েছে',
      PAN: 'P A N গোপন করা হয়েছে',
      NAME: 'নাম গোপন করা হয়েছে',
      TAXPAYER: 'করদাতার নাম গোপন করা হয়েছে',
      ADDRESS: 'ঠিকানা গোপন করা হয়েছে',
      PHONE: 'ফোন নম্বর গোপন করা হয়েছে',
      MOBILE: 'ফোন নম্বর গোপন করা হয়েছে',
      EMAIL: 'ইমেল গোপন করা হয়েছে',
      DIN: 'D I N গোপন করা হয়েছে',
      DEFAULT: 'ব্যক্তিগত তথ্য গোপন করা হয়েছে',
    },
  }

const MONTHS: Record<NarrationLanguage, readonly string[]> = {
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  hi: [
    'जनवरी',
    'फ़रवरी',
    'मार्च',
    'अप्रैल',
    'मई',
    'जून',
    'जुलाई',
    'अगस्त',
    'सितंबर',
    'अक्तूबर',
    'नवंबर',
    'दिसंबर',
  ],
  bn: [
    'জানুয়ারি',
    'ফেব্রুয়ারি',
    'মার্চ',
    'এপ্রিল',
    'মে',
    'জুন',
    'জুলাই',
    'আগস্ট',
    'সেপ্টেম্বর',
    'অক্টোবর',
    'নভেম্বর',
    'ডিসেম্বর',
  ],
}

const CURRENCY_UNIT: Record<NarrationLanguage, string> = {
  en: 'rupees',
  hi: 'रुपये',
  bn: 'টাকা',
}

const PERCENT_UNIT: Record<NarrationLanguage, string> = {
  en: 'percent',
  hi: 'प्रतिशत',
  bn: 'শতাংশ',
}

const SECTION_WORD: Record<NarrationLanguage, string> = {
  en: 'Section',
  hi: 'धारा',
  bn: 'ধারা',
}

function formatSpokenDate(
  year: number,
  month: number,
  day: number,
  language: NarrationLanguage
): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const monthName = MONTHS[language][month - 1]
  if (!monthName) return null
  return `${day} ${monthName} ${year}`
}

function replacePlaceholders(text: string, language: NarrationLanguage): string {
  const labels = PLACEHOLDER_LABELS[language]
  return text.replace(/\[([A-Z][A-Z0-9_]*?)(?:_\d+)?\]/g, (fullMatch, rawKey: string): string => {
    const upper = rawKey.toUpperCase()
    for (const key of Object.keys(labels)) {
      if (key !== 'DEFAULT' && (upper === key || upper.startsWith(`${key}_`))) {
        return labels[key] ?? labels.DEFAULT
      }
    }
    if (upper.includes('REDACTED') || upper.includes('MASKED') || upper.includes('HIDDEN')) {
      return labels.DEFAULT
    }
    return fullMatch
  })
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[•*-]\s+/gm, '')
    .replace(/`/g, '')
}

/**
 * Escapes untrusted text for safe inclusion inside SSML markup.
 */
export function escapeSsml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Deterministically normalizes an explanation for natural-sounding TTS playback
 * across English, Hindi, and Bengali without altering meaning, amounts, dates,
 * or uncertainty caveats.
 */
export function normalizeSpeechText(rawText: string, language: NarrationLanguage): string {
  let text = rawText.replace(/\r\n/g, '\n').trim()
  if (!text) return ''

  // 1. Strip markdown markers while preserving paragraph breaks and content
  text = stripMarkdown(text)

  // 2. Replace masked placeholders with readable localized labels
  text = replacePlaceholders(text, language)

  // 3. Replace section symbol § with spoken word
  text = text.replace(/§\s*/g, `${SECTION_WORD[language]} `)

  // 4. Normalize rupee amounts (supporting ASCII, Devanagari ०-९, and Bengali ০-৯ digits)
  const unit = CURRENCY_UNIT[language]
  text = text.replace(
    /(?:₹|Rs\.?|INR)\s*([0-9০-৯०-९][0-9০-৯०-९,]*(?:\.[0-9০-৯०-९]+)?(?:[ \t]+(?:lakhs?|crores?)\b)?)/gi,
    (_m, amount: string) => `${amount} ${unit}`
  )

  // 5. Normalize ISO dates (YYYY-MM-DD) and DD/MM/YYYY or DD-MM-YYYY
  text = text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (full, y, m, d) => {
    return formatSpokenDate(Number(y), Number(m), Number(d), language) ?? full
  })
  text = text.replace(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g, (full, d, m, y) => {
    return formatSpokenDate(Number(y), Number(m), Number(d), language) ?? full
  })

  // 6. Normalize percentages
  text = text.replace(
    /([0-9০-৯०-९]+(?:\.[0-9০-৯०-९]+)?)\s*%/g,
    (_m, num: string) => `${num} ${PERCENT_UNIT[language]}`
  )

  // 7. Normalize common GST form identifiers for clear pronunciation
  text = text
    .replace(/\bASMT[-\s]?10\b/gi, 'A S M T 10')
    .replace(/\bDRC[-\s]?01A\b/gi, 'D R C 01 A')
    .replace(/\bDRC[-\s]?01\b/gi, 'D R C 01')
    .replace(/\bGSTR[-\s]?3A\b/gi, 'G S T R 3 A')
    .replace(/\bGSTR[-\s]?3B\b/gi, 'G S T R 3 B')
    .replace(/\bGSTR[-\s]?2B\b/gi, 'G S T R 2 B')
    .replace(/\bGSTR[-\s]?1\b/gi, 'G S T R 1')
    .replace(/\bREG[-\s]?17\b/gi, 'R E G 17')
    .replace(/\bRFD[-\s]?08\b/gi, 'R F D 08')

  // 8. Normalize standalone uppercase tax/statutory abbreviations
  text = text
    .replace(/\bGSTIN\b/g, 'G S T I N')
    .replace(/\bCGST\b/g, 'C G S T')
    .replace(/\bSGST\b/g, 'S G S T')
    .replace(/\bIGST\b/g, 'I G S T')
    .replace(/\bCBIC\b/g, 'C B I C')
    .replace(/\bGST\b/g, 'G S T')
    .replace(/\bPAN\b/g, 'P A N')
    .replace(/\bDIN\b/g, 'D I N')
    .replace(/\bITC\b/g, 'I T C')
    .replace(/\bCA\b/g, 'C A')

  // 9. Collapse excess whitespace while keeping paragraph breaks
  text = text
    .split('\n')
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return text
}
