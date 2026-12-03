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

function normalizeMarkdown(markdown) {
  return markdown
    .slice(0, MAX_MARKDOWN_CHARS)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function matchSimple(normalized, pattern, sliceLen = 360) {
  const hit = normalized.match(pattern)
  if (!hit) return null
  return { excerpt: normalized.slice(hit.index, hit.index + sliceLen).trim() }
}

const OTHER_EXTRACTORS = {
  'drc01-sec74': n =>
    matchSimple(n, /74\.\s*Determination of tax not paid or short paid[^\n]{0,120}?fraud/i),
  'drc01-rule142': n => matchSimple(n, /142\.\s*Notice and order for demand of amounts payable/i),
  'drc01-sec73': n =>
    matchSimple(
      n,
      /73\.\s*Determination of tax not paid or short paid[^\n]{0,120}?other than fraud/i
    ),
  'gstr3a-rule68': n => matchSimple(n, /Notice to non-filers of returns[\s\S]{0,60}?FORM GSTR-3A/i),
  'gstr3a-sec46': n => matchSimple(n, /46\.\s*Notice to return defaulters/i),
  'gstr3a-format': n => matchSimple(n, /GSTR-3A[\s|]+Notice to return defaulter/i, 220),
  'drc01a-sec73-5': n =>
    matchSimple(
      n,
      /\(\s*5\s*\)\s*The person chargeable with tax may,\s*before service of notice under sub-section\s*\(\s*1\s*\)/i
    ),
  'drc01a-rule142-2': n =>
    matchSimple(n, /\(\s*2\s*\)\s*Where,\s*before the service of notice or statement/i),
  'drc01a-sec74-5': n =>
    matchSimple(
      n,
      /\(\s*5\s*\)\s*The person chargeable with tax may,\s*before service of notice under sub-section\s*\(\s*1\s*\),[\s\S]{0,160}?fifteen per cent/i
    ),
}

export function extractEvidence(id, markdown) {
  if (typeof markdown !== 'string') return null
  if (id in OTHER_EXTRACTORS) {
    return OTHER_EXTRACTORS[id](normalizeMarkdown(markdown))
  }
  if (id !== 'reply-workflow') return clause(id, markdown)
  const normalized = markdown.slice(0, MAX_MARKDOWN_CHARS).replace(/\s+/g, ' ')
  for (const hit of normalized.matchAll(new RegExp(form10.source, 'gi'))) {
    const start = Math.max(0, hit.index - 75)
    const excerpt = normalized.slice(start, hit.index + 270).trim()
    if (form11.test(excerpt) && /reply/i.test(excerpt)) return { excerpt }
  }
  return null
}

async function fetchMarkdown(url, key, fetcher) {
  try {
    const response = await fetcher(SCRAPES, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url_to_scrape: url, formats: ['markdown'] }),
    })
    if (!response.ok) return { ok: false, httpStatus: response.status }
    const json = await response.json()
    return {
      ok: true,
      markdown: json.result?.markdown_content,
      fetchedAt: new Date().toISOString(),
    }
  } catch {
    return { ok: false }
  }
}

function validateCatalog(catalog, key) {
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
}

async function resolveSource(source, key, fetcher, sharedCache) {
  let fetched = sharedCache.get(source.url)
  if (!fetched) {
    fetched = await fetchMarkdown(source.url, key, fetcher)
    sharedCache.set(source.url, fetched)
  }
  if (!fetched.ok) {
    const result = fetched.httpStatus
      ? { status: 'unavailable', httpStatus: fetched.httpStatus }
      : { status: 'unavailable' }
    return { result, stop: [401, 403, 429].includes(fetched.httpStatus) }
  }
  const evidence = extractEvidence(source.id, fetched.markdown)
  const result = evidence
    ? { status: 'matched', fetchedAt: fetched.fetchedAt, ...evidence }
    : { status: 'unmatched', fetchedAt: fetched.fetchedAt }
  return { result, stop: false }
}

export async function refreshSources(catalog, key, fetcher = fetch, sharedCache = new Map()) {
  validateCatalog(catalog, key)
  const sources = {}
  for (const source of catalog) {
    // Do not log response bodies, credentials, provider IDs, or hosted result URLs.
    const { result, stop } = await resolveSource(source, key, fetcher, sharedCache)
    sources[source.id] = result
    if (stop) break
  }
  return { version: 1, checkedAt: new Date().toISOString(), sources }
}
