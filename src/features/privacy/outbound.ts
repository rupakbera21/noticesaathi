import { maskNotes } from './restore'
import { spanKey } from './mask'
import type { ReviewedCase } from './session'
import type { Category, Mapping } from './types'

export interface PrivacyContext {
  reviewed?: ReviewedCase
  // Return false if the update conflicts with a placeholder already used by this case.
  onMappingChange?: (mapping: Mapping) => boolean | void
}
const IDENTITY_FIELDS: Record<string, Category> = {
  taxpayerGstin: 'GSTIN',
  taxpayerTradeName: 'NAME',
  taxpayerName: 'NAME',
  noticeReferenceNumber: 'REFERENCE',
  noticeReference: 'REFERENCE',
}
const TOKEN = /^\[(?:GSTIN|PAN|EMAIL|PHONE|NAME|ADDRESS|REFERENCE|BANK|HIDDEN)_\d+\]$/

function protectIdentity(
  category: Category | undefined,
  child: unknown,
  revealed: ReadonlySet<string>
): child is string {
  return (
    !!category &&
    typeof child === 'string' &&
    !!child.trim() &&
    !TOKEN.test(child.trim()) &&
    !revealed.has(spanKey(category, child))
  )
}

/** Newly edited export identifiers are protected even without labels in their values. */
function reserveIdentityTokens(
  value: unknown,
  mapping: Map<string, string>,
  source: string,
  revealed: ReadonlySet<string>
) {
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    const category = IDENTITY_FIELDS[key]
    if (protectIdentity(category, child, revealed)) {
      if ([...mapping.values()].includes(child)) continue
      let index = 1
      while (mapping.has(`[${category}_${index}]`) || source.includes(`[${category}_${index}]`))
        index++
      mapping.set(`[${category}_${index}]`, child)
    } else if (child && typeof child === 'object')
      reserveIdentityTokens(child, mapping, source, revealed)
  }
}

/** Use only this representation for later requests; restoration is display/download-only. */
export function redactOutbound<T>(
  value: T,
  reviewed?: ReviewedCase
): { value: T; mapping: Mapping } {
  let mapping: Mapping = new Map(reviewed?.mapping)
  const revealed = reviewed?.revealed ?? new Set<string>()
  const source = JSON.stringify(value)
  reserveIdentityTokens(value, mapping as Map<string, string>, source, revealed)
  const approved = `${reviewed?.maskedText ?? ''} ${source}`
  const walk = (item: unknown): unknown => {
    if (typeof item === 'string') {
      const result = maskNotes(item, mapping, revealed, approved)
      mapping = result.mapping
      return result.text
    }
    if (Array.isArray(item)) return item.map(walk)
    if (item && typeof item === 'object')
      return Object.fromEntries(Object.entries(item).map(([key, child]) => [key, walk(child)]))
    return item
  }
  return { value: walk(value) as T, mapping }
}
