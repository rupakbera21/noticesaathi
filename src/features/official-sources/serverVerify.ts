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

function evaluateClaimAgainstText(statement: string, passage: string): boolean {
  const clean = statement
    .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi, '')
    .toLowerCase()
  const lower = passage.toLowerCase()

  if (/\bwithdraw(?:s|n|al|ing)?\b/.test(clean)) {
    // Recognize only the supported condition. Added qualifiers or negation
    // leave the claim for manual review instead of falling back to keywords.
    const claim = clean
      .trim()
      .match(
        /^furnishing a valid return within (30|60|thirty|sixty) days allows the assessment order to be withdrawn\.?$/
      )
    const condition =
      lower.match(
        /[^.!?]*\bthe assessment order shall be deemed to have been withdrawn if a valid return is furnished within (30|60|thirty|sixty) days(?: of the service of the assessment order(?: under sub-section \(1\))?)?\s*\./
      ) ??
      lower.match(
        /[^.!?]*\bwhere the registered person furnishes a valid return within (30|60|thirty|sixty) days(?: of the service of the assessment order(?: under sub-section \(1\))?)?, the (?:said )?assessment order shall be deemed to have been withdrawn(?:\s*\.|\s+but the liability for payment of interest under\b)/
      )
    const days = (value: string) => ({ thirty: '30', sixty: '60' })[value] ?? value
    return Boolean(
      claim?.[1] &&
      condition?.[1] &&
      !/\b(?:not|no|never|unless|except)\b|n['’]t\b/.test(condition[0]) &&
      days(claim[1]) === days(condition[1])
    )
  }
  if (/\bfraud\b|\bwilful misstatement\b|\bsuppression\b/.test(clean)) {
    return /\bfraud\b|\bsuppression\b/.test(lower) && !/other than[^\n]{0,20}fraud/.test(lower)
  }
  const keywords = clean
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 5 && !['section', 'notice', 'under', 'within', 'shall'].includes(w))
  if (keywords.length === 0) return false
  return keywords.filter(k => lower.includes(k)).length >= Math.min(2, keywords.length)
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
  if (match.matchType === 'partial') {
    return {
      identifier,
      citedInNotice: true,
      matchType: 'partial',
      status: 'needs_review',
      officialTitle: match.entry.officialTitle,
      officialUrl: match.entry.officialUrl,
      authority: match.entry.authority,
      excerpt: null,
      fetchedAt: null,
      cached: false,
      sourceType: 'unmatched',
      scope: `Only base provision (${match.entry.canonicalIdentifier}) is indexed; exact subsection/sub-rule requires manual review.`,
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
    if (!ref || ref.status === 'unavailable') {
      return {
        id: claim.id,
        citationIdentifier: claim.citationIdentifier,
        status: 'unavailable',
        note: 'Official source text could not be retrieved to check this statement.',
      }
    }
    if (ref.matchType !== 'exact' || !ref.excerpt) {
      return {
        id: claim.id,
        citationIdentifier: claim.citationIdentifier,
        status: 'needs_review',
        note: 'Statement requires manual review against the official text.',
      }
    }
    return evaluateClaimAgainstText(claim.statement, ref.excerpt)
      ? {
          id: claim.id,
          citationIdentifier: claim.citationIdentifier,
          status: 'supporting_passage_found',
          note: 'Official passage mentions the cited terms; confirm applicability to your notice facts.',
        }
      : {
          id: claim.id,
          citationIdentifier: claim.citationIdentifier,
          status: 'needs_review',
          note: 'Retrieved official passage does not clearly establish this statement or its conditions.',
        }
  })
}

function computeOverallStatus(
  references: CheckedReference[],
  claims: CheckedClaim[]
): SourceCheckStatus {
  if (
    references.some(r => r.status === 'needs_review') ||
    claims.some(c => c.status === 'needs_review')
  ) {
    return 'needs_review'
  }
  const hasPassage = references.some(r => r.status === 'supporting_passage_found')
  const hasUnavailable =
    references.some(r => r.status === 'unavailable') || claims.some(c => c.status === 'unavailable')
  if (hasUnavailable && !hasPassage) return 'unavailable'
  if (hasPassage) return 'supporting_passage_found'
  return references.length > 0 ? 'reference_matched' : 'needs_review'
}

export async function verifyOfficialSources(
  params: {
    analysisId: string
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
            m.match.entry &&
            isAllowedOfficialUrl(m.match.entry.officialUrl)
        )
        .map(m => m.match.entry!.officialUrl)
    )
  ).slice(0, MAX_LIVE_URLS_PER_CHECK)

  const apiKey = getUsableOlostepKey()
  const scrapeByUrl =
    apiKey && urlsToCheck.length > 0
      ? await scrapeOfficialUrls(urlsToCheck, apiKey, fetcher)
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
