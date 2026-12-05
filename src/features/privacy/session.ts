import { MaskResult, Mapping, ReviewChoices } from './types'

/**
 * One reviewed notice. It lives only in React state: nothing here is written to
 * browser storage, and `mapping` and `source` are never put into a request.
 */
export interface ReviewedCase {
  source: string
  maskedText: string
  mapping: Mapping
  revealed: ReadonlySet<string>
  hiddenCount: number
}

export const MIN_NOTICE_CHARS = 20
export const MAX_NOTICE_CHARS = 25000

export function payloadProblem(maskedText: string, mapping: Mapping): 'short' | 'long' | null {
  if (maskedText.length > MAX_NOTICE_CHARS) return 'long'
  const readable = [...mapping.keys()].reduce(
    (text, token) => text.split(token).join(''),
    maskedText
  )
  return readable.trim().length < MIN_NOTICE_CHARS ? 'short' : null
}

export function createCase(
  source: string,
  choices: ReviewChoices,
  result: MaskResult
): ReviewedCase {
  const { maskedText, mapping, hiddenCount } = result
  return { source, maskedText, mapping, revealed: new Set(choices.revealed), hiddenCount }
}
