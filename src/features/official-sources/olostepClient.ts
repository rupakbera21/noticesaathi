import { takeOfficialSourceBudget } from '@/services/rateLimit'

const OLOSTEP_SCRAPES_URL = 'https://api.olostep.com/v1/scrapes'
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000
const MAX_OLOSTEP_CONCURRENCY = 2
const OLOSTEP_TIMEOUT_MS = 10_000

export interface CachedScrape {
  markdown: string | null
  fetchedAt: string
  expiresAt: number
  unavailableReason?: string
}

const publicSourceCache = new Map<string, CachedScrape>()
const inFlightByUrl = new Map<
  string,
  { owner: string | undefined; promise: Promise<CachedScrape> }
>()

export function resetOlostepCache(): void {
  publicSourceCache.clear()
  inFlightByUrl.clear()
}

export function getUsableOlostepKey(): string | null {
  const key = process.env['OLOSTEP_API_KEY']?.trim()
  if (!key || /^(your[_-]|stub|placeholder|changeme|test-key)/i.test(key)) return null
  return key
}

function getCacheTtlMs(): number {
  const raw = Number(process.env['OFFICIAL_SOURCE_CACHE_TTL_MS'])
  if (Number.isFinite(raw) && raw >= 1000 && raw <= 24 * 60 * 60 * 1000) return raw
  return DEFAULT_CACHE_TTL_MS
}

export async function fetchPublicUrlViaOlostep(
  url: string,
  apiKey: string,
  fetcher: typeof fetch,
  verifiedAnalysisId?: string,
  verifiedClient?: string
): Promise<{ scrape: CachedScrape; wasCached: boolean }> {
  const now = Date.now()
  const cached = publicSourceCache.get(url)
  if (cached && cached.expiresAt > now) {
    return { scrape: cached, wasCached: true }
  }

  const flightKey = `${verifiedAnalysisId ? 'analysis' : 'public'}:${url}`
  let flight = inFlightByUrl.get(flightKey)
  if (!flight) {
    const promise = (async (): Promise<CachedScrape> => {
      const fetchedAt = new Date().toISOString()
      try {
        if (!(await takeOfficialSourceBudget(verifiedAnalysisId, verifiedClient))) {
          return {
            markdown: null,
            fetchedAt,
            expiresAt: 0,
            unavailableReason: 'Budget unavailable',
          }
        }
        const signal =
          typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? AbortSignal.timeout(OLOSTEP_TIMEOUT_MS)
            : undefined
        const response = await fetcher(OLOSTEP_SCRAPES_URL, {
          method: 'POST',
          redirect: 'error',
          ...(signal ? { signal } : {}),
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url_to_scrape: url, formats: ['markdown'] }),
        })
        if (!response.ok) {
          return {
            markdown: null,
            fetchedAt,
            expiresAt: 0,
            unavailableReason: `HTTP ${response.status}`,
          }
        }
        const data = (await response.json()) as { result?: { markdown_content?: unknown } }
        const markdown =
          typeof data?.result?.markdown_content === 'string' ? data.result.markdown_content : null
        if (!markdown) {
          return { markdown: null, fetchedAt, expiresAt: 0, unavailableReason: 'Empty content' }
        }
        const entry: CachedScrape = { markdown, fetchedAt, expiresAt: Date.now() + getCacheTtlMs() }
        publicSourceCache.set(url, entry)
        return entry
      } catch {
        return { markdown: null, fetchedAt, expiresAt: 0, unavailableReason: 'Request failed' }
      } finally {
        inFlightByUrl.delete(flightKey)
      }
    })()
    flight = { owner: verifiedAnalysisId, promise }
    inFlightByUrl.set(flightKey, flight)
  }

  const scrape = await flight.promise
  if (scrape.unavailableReason === 'Budget unavailable' && flight.owner !== verifiedAnalysisId) {
    // A denial belongs only to the analysis whose allowance was checked.
    return fetchPublicUrlViaOlostep(url, apiKey, fetcher, verifiedAnalysisId, verifiedClient)
  }
  return { scrape, wasCached: false }
}

export async function scrapeOfficialUrls(
  urls: string[],
  apiKey: string,
  fetcher: typeof fetch,
  verifiedAnalysisId?: string,
  verifiedClient?: string
): Promise<Map<string, { scrape: CachedScrape; wasCached: boolean }>> {
  const results = new Map<string, { scrape: CachedScrape; wasCached: boolean }>()
  let nextIdx = 0
  async function worker() {
    while (nextIdx < urls.length) {
      const url = urls[nextIdx++]!
      results.set(
        url,
        await fetchPublicUrlViaOlostep(url, apiKey, fetcher, verifiedAnalysisId, verifiedClient)
      )
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(MAX_OLOSTEP_CONCURRENCY, urls.length) }, () => worker())
  )
  return results
}
