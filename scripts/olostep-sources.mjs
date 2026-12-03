const SCRAPES = 'https://api.olostep.com/v1/scrapes'
const MAX_SOURCES = 3
const MAX_MARKDOWN_CHARS = 1_200_000
export const REFRESH_INTERVAL_MS = 60 * 60 * 1000

const form10 = /\bASMT\s*[-–]?\s*10\b/i
const form11 = /\bASMT\s*[-–]?\s*11\b/i
const pageRule = /\b99\s*\.?\s*(?:\(1\)\s*)?Scrutiny of returns\b/i
const bound = /(?:not exceeding|within)\s+(fifteen|thirty|15|30)\s+days\b/i

function clause(id, markdown) {
  const normalized = markdown
    .slice(0, MAX_MARKDOWN_CHARS)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const unnumbered = /\bScrutiny of returns\b/i
  const heading = id === 'cbic-web-copy' ? unnumbered : pageRule
  const candidate = normalized.matchAll(new RegExp(heading.source, 'gi'))
  for (const match of candidate) {
    const window = normalized.slice(match.index, match.index + 2400)
    const position = window.search(form10)
    if (id === 'cbic-web-copy' && (position < 0 || !/section 61/i.test(window.slice(0, position))))
      continue
    const search = position < 0 ? '' : window.slice(position, position + 550)
    const days = search.match(bound)
    if (days && /date of service/i.test(search)) {
      return {
        excerpt: search.slice(0, 410).trim(),
        daysMentioned: /15|fifteen/i.test(days[1]) ? 15 : 30,
      }
    }
  }
  return null
}

export function extractEvidence(id, markdown) {
  if (typeof markdown !== 'string') return null
  if (id !== 'reply-workflow') return clause(id, markdown)
  const normalized = markdown.slice(0, MAX_MARKDOWN_CHARS).replace(/\s+/g, ' ')
  for (const hit of normalized.matchAll(new RegExp(form10.source, 'gi'))) {
    const start = Math.max(0, hit.index - 75)
    const excerpt = normalized.slice(start, hit.index + 270).trim()
    if (form11.test(excerpt) && /reply/i.test(excerpt)) return { excerpt }
  }
  return null
}

async function scrape(source, key, fetcher) {
  try {
    const response = await fetcher(SCRAPES, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url_to_scrape: source.url, formats: ['markdown'] }),
    })
    if (!response.ok) return { status: 'unavailable', httpStatus: response.status }
    const json = await response.json()
    const evidence = extractEvidence(source.id, json.result?.markdown_content)
    const fetchedAt = new Date().toISOString()
    return evidence
      ? { status: 'matched', fetchedAt, ...evidence }
      : { status: 'unmatched', fetchedAt }
  } catch {
    return { status: 'unavailable' }
  }
}

export async function refreshSources(catalog, key, fetcher = fetch) {
  if (!key || catalog.length !== MAX_SOURCES) throw Error('Invalid source refresh configuration.')
  for (const source of catalog) {
    const url = new URL(source.url)
    if (
      url.origin !== 'https://cbic-gst.gov.in' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw Error('Source not on the approved CBIC list.')
    }
  }
  const sources = {}
  for (const source of catalog) {
    // Do not log response bodies, credentials, provider IDs, or hosted result URLs.
    const result = await scrape(source, key, fetcher)
    sources[source.id] = result
    if ([401, 403, 429].includes(result.httpStatus)) break
  }
  return { version: 1, checkedAt: new Date().toISOString(), sources }
}
