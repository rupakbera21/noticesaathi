import { KbChunk } from '@/schemas/kb'
import chunksData from '../../../data/kb/chunks.json'
import {
  CachedScrape,
  getUsableOlostepKey,
  resetOlostepCache,
  scrapeOfficialUrls,
} from './olostepClient'
import {
  CheckedClaim,
  CheckedReference,
  isAllowedOfficialUrl,
  isProvisionSubdivision,
  matchRegistryIdentifier,
  normalizeIdentifier,
  OfficialProvisionEntry,
  SourceCheckStatus,
  VerifySourcesResult,
} from './registry'

export type { CheckedClaim, CheckedReference, SourceCheckStatus, VerifySourcesResult }

const MAX_LIVE_URLS_PER_CHECK = 3
const MAX_MARKDOWN_CHARS = 1_200_000

const kbChunks = chunksData as unknown as KbChunk[]

export function _resetSourceVerifyCacheForTesting(): void {
  resetOlostepCache()
}

function extractPassageForEntry(entry: OfficialProvisionEntry, markdown: string): string | null {
  const clean = markdown
    .slice(0, MAX_MARKDOWN_CHARS)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const hit = clean.match(entry.pattern)
  if (!hit || hit.index === undefined) return null
  if (entry.key === 'sec-62') {
    // Subsection (2) follows the longer assessment paragraph in the official text.
    const section = clean.slice(hit.index, hit.index + 1000)
    const nextSection = section.search(/\b63\.\s*assessment of unregistered persons\b/i)
    return (nextSection < 0 ? section : section.slice(0, nextSection)).trim()
  }
  return clean.slice(hit.index, hit.index + 360).trim()
}

function findLocalKbChunk(entry: OfficialProvisionEntry): KbChunk | null {
  return (
    kbChunks.find(
      c =>
        c.normalizedId.toLowerCase() === entry.key ||
        normalizeIdentifier(c.identifier) === normalizeIdentifier(entry.canonicalIdentifier)
    ) ?? null
  )
}

function supportsSection62Withdrawal(statement: string, passage: string): boolean {
  // Match a known filing condition; all other propositions require manual review.
  const claim = statement
    .toLowerCase()
    .trim()
    .match(
      /^furnishing a valid return within (30|60|thirty|sixty) days allows the assessment order to be withdrawn\.?$/
    )
  if (!claim?.[1]) return false

  const lower = passage.toLowerCase()
  const condition =
    lower.match(
      /(?:^|[.!?])\s*(?:—\s*)?(?:where a registered person fails to furnish the return under section 39 even after notice under section 46,\s*)?the assessment order shall be deemed to have been withdrawn if a valid return is furnished within (30|60|thirty|sixty) days(?: of the service of the assessment order(?: under sub-section \(1\))?)?\s*\./
    ) ??
    lower.match(
      /(?:^|[.!?])\s*(?:\(2\)\s*)?where the registered person furnishes a valid return within (30|60|thirty|sixty) days(?: of the service of the assessment order(?: under sub-section \(1\))?)?, the (?:said )?assessment order shall be deemed to have been withdrawn(?:\s*\.|\s+but the liability for payment of interest under\b)/
    )
  const days = (value: string) => ({ thirty: '30', sixty: '60' })[value] ?? value
  return Boolean(condition?.[1] && days(claim[1]) === days(condition[1]))
}

function buildMatchedReference(
  identifier: string,
  entry: OfficialProvisionEntry,
  fetched: { scrape: CachedScrape; wasCached: boolean } | undefined,
  hasApiKey: boolean
): CheckedReference {
  const excerpt = fetched?.scrape.markdown
    ? extractPassageForEntry(entry, fetched.scrape.markdown)
    : null
  if (excerpt && fetched) {
    return {
      identifier,
      citedInNotice: true,
      matchType: 'exact',
      status: 'supporting_passage_found',
      officialTitle: entry.officialTitle,
      officialUrl: entry.officialUrl,
      authority: entry.authority,
      excerpt,
      fetchedAt: fetched.scrape.fetchedAt,
      cached: fetched.wasCached,
      sourceType: fetched.wasCached ? 'cached_olostep' : 'live_olostep',
      scope:
        'Official provision passage retrieved. Confirm applicability and amendments for your tax period.',
      amendmentNote: entry.amendmentNote,
    }
  }
  const kb = findLocalKbChunk(entry)
  if (!hasApiKey && kb) {
    return {
      identifier,
      citedInNotice: true,
      matchType: 'exact',
      status: 'reference_matched',
      officialTitle: entry.officialTitle,
      officialUrl: entry.officialUrl,
      authority: entry.authority,
      excerpt: kb.content.slice(0, 320),
      fetchedAt: kb.fetchedAt,
      cached: true,
      sourceType: 'local_kb',
      scope:
        'Matched to local CBIC reference summary (live Olostep fetch unavailable without server key).',
      amendmentNote: entry.amendmentNote,
    }
  }
  return {
    identifier,
    citedInNotice: true,
    matchType: 'exact',
    status: 'unavailable',
    officialTitle: entry.officialTitle,
    officialUrl: entry.officialUrl,
    authority: entry.authority,
    excerpt: kb ? kb.content.slice(0, 260) : null,
    fetchedAt: null,
    cached: false,
    sourceType: 'unavailable',
    scope:
      'Live official source retrieval is temporarily unavailable; verify directly on the official CBIC portal.',
    amendmentNote: entry.amendmentNote,
  }
}

function buildReferenceResult(
  identifier: string,
  match: ReturnType<typeof matchRegistryIdentifier>,
  scrapeByUrl: Map<string, { scrape: CachedScrape; wasCached: boolean }>,
  hasApiKey: boolean
): CheckedReference {
  if (match.matchType === 'unmatched' || !match.entry) {
    return {
      identifier,
      citedInNotice: true,
      matchType: 'unmatched',
      status: 'needs_review',
      officialTitle: null,
      officialUrl: null,
      authority: null,
      excerpt: null,
      fetchedAt: null,
      cached: false,
      sourceType: 'unmatched',
      scope: 'Identifier did not match a verified provision in the official GST registry.',
    }
  }
  if (match.matchType === 'partial' || isProvisionSubdivision(identifier)) {
    return {
      identifier,
      citedInNotice: true,
      matchType: match.matchType,
      status: 'needs_review',
      officialTitle: match.entry.officialTitle,
      officialUrl: match.entry.officialUrl,
      authority: match.entry.authority,
      excerpt: null,
      fetchedAt: null,
      cached: false,
      sourceType: match.matchType === 'exact' ? 'unavailable' : 'unmatched',
      scope: `Passage matching covers only the base provision (${match.entry.canonicalIdentifier}). Review the cited subdivision in the official source.`,
      amendmentNote: match.entry.amendmentNote,
    }
  }
  return buildMatchedReference(
    identifier,
    match.entry,
    scrapeByUrl.get(match.entry.officialUrl),
    hasApiKey
  )
}

function evaluateClaims(
  claims: Array<{ id: string; statement: string; citationIdentifier: string }>,
  references: CheckedReference[]
): CheckedClaim[] {
  const refByNorm = new Map(references.map(r => [normalizeIdentifier(r.identifier), r]))
  return claims.map(claim => {
    const ref = refByNorm.get(normalizeIdentifier(claim.citationIdentifier))
    const result = {
      id: claim.id,
      citationIdentifier: claim.citationIdentifier,
      sourceType: ref?.sourceType ?? null,
    }
    if (!ref || ref.status === 'unavailable') {
      return {
        ...result,
        status: 'unavailable',
        note: 'Official source text could not be retrieved to check this statement.',
      }
    }
    if (
      ref.status === 'supporting_passage_found' &&
      (ref.sourceType === 'live_olostep' || ref.sourceType === 'cached_olostep') &&
      ref.excerpt &&
      normalizeIdentifier(ref.identifier) === 'section62' &&
      supportsSection62Withdrawal(claim.statement, ref.excerpt)
    ) {
      return {
        ...result,
        status: 'supporting_passage_found',
        note: 'Retrieved official text supports this filing condition; confirm applicability to your notice facts.',
      }
    }
    return {
      ...result,
      status: 'needs_review',
      note: 'This statement requires manual review against the official text.',
    }
  })
}

function computeOverallStatus(
  references: CheckedReference[],
  claims: CheckedClaim[]
): SourceCheckStatus {
  const statuses = [...references.map(r => r.status), ...claims.map(c => c.status)]
  const hasUnavailable = statuses.includes('unavailable')
  if (hasUnavailable)
    return statuses.some(status => status !== 'unavailable')
      ? 'partially_unavailable'
      : 'unavailable'
  if (
    references.some(r => r.status === 'needs_review') ||
    claims.some(c => c.status === 'needs_review')
  ) {
    return 'needs_review'
  }
  const hasPassage = references.some(r => r.status === 'supporting_passage_found')
  if (hasPassage) return 'supporting_passage_found'
  return references.length > 0 ? 'reference_matched' : 'needs_review'
}

export async function verifyOfficialSources(
  params: {
    analysisId: string
    verifiedAnalysisId?: string
    verifiedClient?: string
    citations: Array<{ identifier: string }>
    claims?: Array<{ id: string; statement: string; citationIdentifier: string }>
  },
  fetcher: typeof fetch = fetch
): Promise<VerifySourcesResult> {
  const seen = new Set<string>()
  const matches = params.citations
    .filter(c => {
      const key = normalizeIdentifier(c.identifier)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map(c => ({ identifier: c.identifier, match: matchRegistryIdentifier(c.identifier) }))

  const urlsToCheck = Array.from(
    new Set(
      matches
        .filter(
          m =>
            m.match.matchType === 'exact' &&
            !isProvisionSubdivision(m.identifier) &&
            m.match.entry &&
            isAllowedOfficialUrl(m.match.entry.officialUrl)
        )
        .map(m => m.match.entry!.officialUrl)
    )
  ).slice(0, MAX_LIVE_URLS_PER_CHECK)

  const apiKey = getUsableOlostepKey()
  const scrapeByUrl =
    apiKey && urlsToCheck.length > 0
      ? await scrapeOfficialUrls(
          urlsToCheck,
          apiKey,
          fetcher,
          params.verifiedAnalysisId,
          params.verifiedClient
        )
      : new Map()

  const references = matches.map(m =>
    buildReferenceResult(m.identifier, m.match, scrapeByUrl, Boolean(apiKey))
  )
  const claims = evaluateClaims(params.claims ?? [], references)

  return {
    analysisId: params.analysisId,
    overallStatus: computeOverallStatus(references, claims),
    checkedAt: new Date().toISOString(),
    references,
    claims,
    privateFactsNote:
      'Public sources only check statutory references. Payments, filing dates, receipt dates, and notice amounts require your own records.',
  }
}
