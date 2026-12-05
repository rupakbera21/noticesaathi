export type SourceCheckStatus =
  | 'reference_matched'
  | 'supporting_passage_found'
  | 'needs_review'
  | 'unavailable'
  | 'partially_unavailable'

export interface CheckedReference {
  identifier: string
  citedInNotice: boolean
  matchType: 'exact' | 'partial' | 'unmatched'
  status: SourceCheckStatus
  officialTitle: string | null
  officialUrl: string | null
  authority: string | null
  excerpt: string | null
  fetchedAt: string | null
  cached: boolean
  sourceType: 'live_olostep' | 'cached_olostep' | 'local_kb' | 'unmatched' | 'unavailable'
  scope: string
  amendmentNote?: string
}

export interface CheckedClaim {
  id: string
  citationIdentifier: string
  status: 'supporting_passage_found' | 'needs_review' | 'unavailable'
  sourceType: CheckedReference['sourceType'] | null
  note: string
}

export interface VerifySourcesResult {
  analysisId: string
  overallStatus: SourceCheckStatus
  checkedAt: string
  references: CheckedReference[]
  claims: CheckedClaim[]
  privateFactsNote: string
}

export const ALLOWED_OFFICIAL_HOSTS = new Set([
  'cbic-gst.gov.in',
  'www.cbic-gst.gov.in',
  'indiacode.nic.in',
  'www.indiacode.nic.in',
  'gst.gov.in',
  'www.gst.gov.in',
  'zotax.nic.in',
  'services.gst.gov.in',
])

export function isAllowedOfficialUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'https:' && ALLOWED_OFFICIAL_HOSTS.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

export interface OfficialProvisionEntry {
  key: string
  canonicalIdentifier: string
  officialTitle: string
  authority: string
  officialUrl: string
  pattern: RegExp
  amendmentNote?: string
  aliases: string[]
}

export const OFFICIAL_PROVISION_REGISTRY: OfficialProvisionEntry[] = [
  {
    key: 'sec-61',
    canonicalIdentifier: 'Section 61',
    officialTitle: 'CGST Act, 2017 — Section 61 (Scrutiny of returns)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /61\.\s*Scrutiny of returns/i,
    aliases: ['sec-61', 'section61', 'sec61'],
  },
  {
    key: 'sec-62',
    canonicalIdentifier: 'Section 62',
    officialTitle: 'CGST Act, 2017 — Section 62 (Assessment of non-filers of returns)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /62\.\s*Assessment of non-filers of returns/i,
    amendmentNote:
      'Finance Act, 2023 (w.e.f. 01-10-2023) extended the return-filing withdrawal window from 30 days to 60 days (and up to 120 days with additional late fee).',
    aliases: ['sec-62', 'section62', 'sec62'],
  },
  {
    key: 'sec-46',
    canonicalIdentifier: 'Section 46',
    officialTitle: 'CGST Act, 2017 — Section 46 (Notice to return defaulters)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /46\.\s*Notice to return defaulters/i,
    aliases: ['sec-46', 'section46', 'sec46'],
  },
  {
    key: 'sec-47',
    canonicalIdentifier: 'Section 47',
    officialTitle: 'CGST Act, 2017 — Section 47 (Levy of late fee)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /47\.\s*Levy of late fee/i,
    aliases: ['sec-47', 'section47', 'sec47'],
  },
  {
    key: 'sec-50',
    canonicalIdentifier: 'Section 50',
    officialTitle: 'CGST Act, 2017 — Section 50 (Interest on delayed payment of tax)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /50\.\s*Interest on delayed payment of tax/i,
    aliases: ['sec-50', 'section50', 'sec50'],
  },
  {
    key: 'sec-73',
    canonicalIdentifier: 'Section 73',
    officialTitle: 'CGST Act, 2017 — Section 73 (Determination of tax — non-fraud)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /73\.\s*Determination of tax not paid or short paid[^\n]{0,120}?other than fraud/i,
    amendmentNote:
      'Finance (No. 2) Act, 2024 introduced Section 74A for FY 2024-25 onwards; Section 73 applies up to FY 2023-24.',
    aliases: ['sec-73', 'section73', 'sec73', 'section73(1)', 'section73(5)'],
  },
  {
    key: 'sec-74',
    canonicalIdentifier: 'Section 74',
    officialTitle: 'CGST Act, 2017 — Section 74 (Determination of tax — fraud / suppression)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /74\.\s*Determination of tax not paid or short paid[^\n]{0,120}?fraud/i,
    amendmentNote:
      'Finance (No. 2) Act, 2024 introduced Section 74A for FY 2024-25 onwards; Section 74 applies up to FY 2023-24.',
    aliases: ['sec-74', 'section74', 'sec74', 'section74(1)', 'section74(5)'],
  },
  {
    key: 'sec-29',
    canonicalIdentifier: 'Section 29',
    officialTitle: 'CGST Act, 2017 — Section 29 (Cancellation or suspension of registration)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
    pattern: /29\.\s*Cancellation(?: or suspension)? of registration/i,
    aliases: ['sec-29', 'section29', 'sec29'],
  },
  {
    key: 'rule-68',
    canonicalIdentifier: 'Rule 68',
    officialTitle: 'CGST Rules, 2017 — Rule 68 (Notice to non-filers of returns)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/cgst-rules-01july2017.pdf',
    pattern:
      /68\.\s*Notice to non-filers of returns|Notice to non-filers of returns[\s\S]{0,80}?GSTR-3A/i,
    aliases: ['rule-68', 'rule68'],
  },
  {
    key: 'rule-99',
    canonicalIdentifier: 'Rule 99',
    officialTitle: 'CGST Rules, 2017 — Rule 99 (Scrutiny of returns)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/assessment-audit-rules.html',
    pattern: /(?:99\s*\.?\s*)?Scrutiny of returns[\s\S]{0,600}?ASMT\s*[-–]?\s*10/i,
    amendmentNote:
      'Undated CBIC webpage mentions 15 days from service, while the 2019 rules compilation mentions 30 days. Verify the date and rule version on your notice.',
    aliases: ['rule-99', 'rule99'],
  },
  {
    key: 'rule-142',
    canonicalIdentifier: 'Rule 142',
    officialTitle: 'CGST Rules, 2017 — Rule 142 (Notice and order for demand of amounts payable)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/cgst-rules-01july2017.pdf',
    pattern: /142\.\s*Notice and order for demand of amounts payable/i,
    aliases: ['rule-142', 'rule142', 'rule142(1)', 'rule142(1a)', 'rule142(2)'],
  },
  {
    key: 'asmt-10',
    canonicalIdentifier: 'ASMT-10',
    officialTitle: 'CBIC: Return scrutiny workflow (FORM GST ASMT-10 / ASMT-11)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/press-note-cbic-110523-scrutiny-module.pdf',
    pattern: /ASMT\s*[-–]?\s*10[\s\S]{0,200}?ASMT\s*[-–]?\s*11/i,
    aliases: ['asmt10', 'formgstasmt10'],
  },
  {
    key: 'drc-01',
    canonicalIdentifier: 'DRC-01',
    officialTitle: 'CBIC: Summary of Show Cause Notice (FORM GST DRC-01)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/cgst-rules-01july2017.pdf',
    pattern: /142\.\s*Notice and order for demand[\s\S]{0,300}?DRC\s*[-–]?\s*01/i,
    aliases: ['drc01', 'formgstdrc01'],
  },
  {
    key: 'drc-01a',
    canonicalIdentifier: 'DRC-01A',
    officialTitle: 'CBIC: Pre-SCN intimation (FORM GST DRC-01A u/r 142(1A))',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/cgst-rules-01july2017.pdf',
    pattern: /before the service of notice or statement|DRC\s*[-–]?\s*01A/i,
    aliases: ['drc01a', 'formgstdrc01a'],
  },
  {
    key: 'gstr-3a',
    canonicalIdentifier: 'GSTR-3A',
    officialTitle: 'CBIC: Notice to return defaulter (FORM GSTR-3A u/s 46)',
    authority: 'CBIC / Govt of India',
    officialUrl: 'https://cbic-gst.gov.in/pdf/03062017-return-formats.pdf',
    pattern: /GSTR-3A[\s|]+Notice to return defaulter/i,
    aliases: ['gstr3a', 'formgstr3a'],
  },
]

function parseProvision(identifier: string): { base: string; subsections: string } | null {
  const match = identifier
    .trim()
    .toLowerCase()
    .match(/^(section|sec\.?|rule)\s*-?\s*(\d+[a-z]?)((?:\s*\(\s*[a-z0-9]+\s*\))*)$/)
  if (!match) return null

  const prefix = match[1] === 'rule' ? 'rule' : 'section'
  return { base: `${prefix}${match[2]}`, subsections: (match[3] ?? '').replace(/\s+/g, '') }
}

export function isProvisionSubdivision(identifier: string): boolean {
  return Boolean(parseProvision(identifier)?.subsections)
}

export function normalizeIdentifier(identifier: string): string {
  const provision = parseProvision(identifier)
  if (provision) return provision.base + provision.subsections
  // Keep punctuation boundaries on unparsed provision references as well.
  if (/^\s*(?:section|sec\.?|rule)(?=\s|\d|[-.])/i.test(identifier)) {
    return identifier.trim().toLowerCase().replace(/\s+/g, ' ')
  }
  return identifier.toLowerCase().replace(/[^a-z0-9]/g, '')
}

const EXACT_ALIAS_MAP = new Map<string, OfficialProvisionEntry>()
for (const entry of OFFICIAL_PROVISION_REGISTRY) {
  for (const alias of entry.aliases) {
    EXACT_ALIAS_MAP.set(normalizeIdentifier(alias), entry)
  }
}

export function matchRegistryIdentifier(rawIdentifier: string): {
  matchType: 'exact' | 'partial' | 'unmatched'
  entry: OfficialProvisionEntry | null
} {
  const exact = EXACT_ALIAS_MAP.get(normalizeIdentifier(rawIdentifier))
  if (exact) return { matchType: 'exact', entry: exact }

  // Keep base-only matches for references with a subsection or additional context.
  const base = rawIdentifier.trim().match(/^(?:section|sec\.?|rule)\s*-?\s*\d+[a-z]?\b/i)?.[0]
  if (base) {
    const baseEntry = EXACT_ALIAS_MAP.get(normalizeIdentifier(base))
    if (baseEntry) return { matchType: 'partial', entry: baseEntry }
  }

  return { matchType: 'unmatched', entry: null }
}
