export type Category =
  'GSTIN' | 'PAN' | 'EMAIL' | 'PHONE' | 'NAME' | 'ADDRESS' | 'REFERENCE' | 'BANK' | 'HIDDEN'

export type Confidence = 'likely' | 'possible'

/** A range in the original notice. Offsets are UTF-16 indices into the unchanged source. */
export interface Span {
  start: number
  end: number
  category: Category
  confidence: Confidence
}

/** A span with its identity. All occurrences of one identifier share a key and a placeholder. */
export interface MaskSpan extends Span {
  key: string
  value: string
  placeholder: string
  masked: boolean
  manualPhrase: string | null
}

export interface ReviewChoices {
  /** Keys the user chose to show. Everything else stays hidden. */
  revealed: ReadonlySet<string>
  /** Phrases the user asked to hide, in the order added. */
  phrases: readonly string[]
}

/** Placeholder to original value. Held in browser memory only and never serialised into a request. */
export type Mapping = ReadonlyMap<string, string>

export interface MaskResult {
  spans: MaskSpan[]
  maskedText: string
  mapping: Mapping
  hiddenCount: number
}
