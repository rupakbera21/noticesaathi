import rawDataset from '../../../evals/dataset/synthetic-notices.json'
import type {
  SampleCatalogueItem,
  SampleCatalogueResponse,
  SampleCategoryCount,
  SampleNoticeCategory,
} from './types'

interface RawNoticeRecord {
  id: string
  title: string
  noticeType: string
  rawText: string
}

const CATEGORY_DEFS: ReadonlyArray<{ id: SampleNoticeCategory; label: string }> = [
  { id: 'ASMT_10', label: 'ASMT-10' },
  { id: 'DRC_01', label: 'DRC-01' },
  { id: 'DRC_01A', label: 'DRC-01A' },
  { id: 'GSTR_3A', label: 'GSTR-3A' },
  { id: 'REG_17', label: 'REG-17' },
  { id: 'RFD_08', label: 'RFD-08' },
  { id: 'OTHER', label: 'Other notices' },
]

const CATEGORY_LABEL_MAP: Record<SampleNoticeCategory, string> = {
  ASMT_10: 'ASMT-10',
  DRC_01: 'DRC-01',
  DRC_01A: 'DRC-01A',
  GSTR_3A: 'GSTR-3A',
  REG_17: 'REG-17',
  RFD_08: 'RFD-08',
  OTHER: 'Other notices',
}

function mapNoticeTypeToCategory(noticeType: string): SampleNoticeCategory {
  switch (noticeType) {
    case 'ASMT_10_SCRUTINY':
      return 'ASMT_10'
    case 'DRC_01_DEMAND_FRAUD':
    case 'DRC_01_DEMAND_NON_FRAUD':
      return 'DRC_01'
    case 'DRC_01A':
      return 'DRC_01A'
    case 'GSTR_3A_NON_FILER':
      return 'GSTR_3A'
    case 'REG_17_REGISTRATION_CANCEL':
      return 'REG_17'
    case 'RFD_08_REFUND_SCN':
      return 'RFD_08'
    default:
      return 'OTHER'
  }
}

const BOILERPLATE_LINE =
  /^(?:FORM\s+GST\b|\[See\s+rule\b|Reference(?:\s+No)?\s*:|Ref\.?\s*:|Date\s*:|Notice\s+Date\s*:|GSTIN\s*:|Legal\s+Name\s*:|Trade\s+Name\s*:|Name\s*:|To,?\s*$|Subject\s*:)/i

function extractPreview(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
  const meaningful = lines.filter(l => !BOILERPLATE_LINE.test(l))
  const chosen = (meaningful.length > 0 ? meaningful : lines).slice(0, 2).join(' ')
  if (chosen.length <= 145) return chosen
  return `${chosen.slice(0, 142).trimEnd()}...`
}

function extractFactCue(rawText: string): string | null {
  const fy =
    /\b(?:FY|Tax Period)\s*[:-]?\s*(FY\s*\d{4}-\d{2}|[A-Z][a-z]+\s+\d{4}(?:\s+to\s+[A-Z][a-z]+\s+\d{4})?)/i.exec(
      rawText
    )
  if (fy?.[1]) return fy[1].trim()
  const sec = /\b(Section\s+\d+[A-Za-z]?(?:\([0-9a-zA-Z]+\))*)/i.exec(rawText)
  if (sec?.[1]) return sec[1].trim()
  return null
}

/**
 * Strips internal scenario tags (e.g. `(tax-only, below-threshold-499999)`) and
 * converts evaluation titles into neutral, human-readable display titles.
 */
function buildNeutralTitle(
  rawTitle: string,
  category: SampleNoticeCategory,
  rawText: string,
  indexInCat: number
): string {
  const hasEvalTag = /\([a-z0-9-]+(?:,\s*[a-z0-9-]+)*\)\s*$/.test(rawTitle)
  if (!hasEvalTag) return rawTitle.trim()

  const base = rawTitle
    .replace(/\s*\([a-z0-9-]+(?:,\s*[a-z0-9-]+)*\)\s*$/, '')
    .replace(/\b(?:Non-Fraud|Fraud)\s+/gi, '')
    .trim()
  const label = base || `${CATEGORY_LABEL_MAP[category]} Notice`
  const cue = extractFactCue(rawText)
  return cue ? `${label} #${indexInCat} — ${cue}` : `${label} #${indexInCat}`
}

function buildCatalogue(): SampleCatalogueResponse {
  const notices = (rawDataset as { notices: RawNoticeRecord[] }).notices
  const seenIds = new Set<string>()
  const catIndex = new Map<SampleNoticeCategory, number>()

  const items: SampleCatalogueItem[] = notices.map(entry => {
    if (!entry.id || seenIds.has(entry.id)) {
      throw new Error(`Duplicate or missing sample notice id: ${entry.id}`)
    }
    seenIds.add(entry.id)

    const category = mapNoticeTypeToCategory(entry.noticeType)
    const nextIdx = (catIndex.get(category) ?? 0) + 1
    catIndex.set(category, nextIdx)

    // Explicit allowlist: only public display fields and untouched rawText are projected.
    return {
      id: entry.id,
      category,
      categoryLabel: CATEGORY_LABEL_MAP[category],
      title: buildNeutralTitle(entry.title, category, entry.rawText, nextIdx),
      preview: extractPreview(entry.rawText),
      rawText: entry.rawText,
    }
  })

  const categories: SampleCategoryCount[] = [
    { id: 'ALL', label: 'All notices', count: items.length },
    ...CATEGORY_DEFS.map(def => ({
      id: def.id,
      label: def.label,
      count: catIndex.get(def.id) ?? 0,
    })),
  ]

  return { total: items.length, categories, items }
}

let cachedCatalogue: SampleCatalogueResponse | null = null

export function getSampleCatalogue(): SampleCatalogueResponse {
  if (!cachedCatalogue) {
    cachedCatalogue = buildCatalogue()
  }
  return cachedCatalogue
}

export function getSampleCatalogueTotal(): number {
  return getSampleCatalogue().total
}
