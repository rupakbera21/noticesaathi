import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { extractEvidence, refreshSources } from './olostep-sources.mjs'

const catalog = JSON.parse(
  readFileSync(new URL('../src/features/official-sources/catalog.json', import.meta.url), 'utf8')
)
const rule = day =>
  `## 99. Scrutiny of returns
  (1) Under section 61, the officer issues FORM GST ASMT-10 and seeks an explanation within such time,
  not exceeding ${day} days from the date of service of the notice.`
const reply =
  'A discrepancy is communicated under FORM ASMT-10 and the taxpayer sends a reply in ASMT-11.'
const response = (text, status = 200) =>
  new Response(JSON.stringify({ result: { markdown_content: text } }), { status })

test('recognizes relevant passages and rejects irrelevant day limits and partial matches', () => {
  const webCopy = rule('fifteen').replace('99.', '2.')
  assert.equal(extractEvidence('cbic-web-copy', webCopy).daysMentioned, 15)
  assert.equal(extractEvidence('cbic-web-copy', webCopy.replace('section 61', 'section 99')), null)
  assert.equal(extractEvidence('cbic-2019-copy', rule('30')).daysMentioned, 30)
  assert.equal(extractEvidence('reply-workflow', reply).excerpt, reply)
  assert.equal(extractEvidence('cbic-web-copy', rule('ten')), null)
  assert.equal(extractEvidence('cbic-web-copy', 'ASMT-10 expires in fifteen days'), null)
  assert.equal(extractEvidence('reply-workflow', 'This text mentions ASMT-11 only'), null)
})

test('calls only the fixed endpoint with approved public URLs and requests plain markdown', async () => {
  const requests = []
  const fetcher = (url, options) => {
    requests.push([url, options])
    return response([reply, rule('15'), rule('30')][requests.length - 1])
  }
  const result = await refreshSources(catalog, 'test-value', fetcher)
  assert.equal(requests.length, 3)
  assert.deepEqual(
    requests.map(([url, options]) => [
      url,
      options.method,
      options.redirect,
      JSON.parse(options.body),
    ]),
    catalog.map(source => [
      'https://api.olostep.com/v1/scrapes',
      'POST',
      'error',
      { url_to_scrape: source.url, formats: ['markdown'] },
    ])
  )
  assert.deepEqual(
    Object.values(result.sources).map(x => x.status),
    Array(3).fill('matched')
  )
  assert.ok(!JSON.stringify(result).includes('test-value'))
})

test('stops on authentication or rate limit errors, and does not claim a live match', async () => {
  for (const code of [401, 403, 429]) {
    let calls = 0
    const result = await refreshSources(catalog, 'test-value', () => {
      calls++
      return response('not used', code)
    })
    assert.equal(calls, 1)
    assert.deepEqual(result.sources['reply-workflow'], { status: 'unavailable', httpStatus: code })
  }
})

test('rejects unapproved hosts before contacting Olostep; handles unparsable content safely', async () => {
  await assert.rejects(
    refreshSources(
      [...catalog.slice(0, 2), { ...catalog[2], url: 'https://example.com' }],
      'test-value',
      () => {
        assert.fail('Unexpected network request')
      }
    ),
    /approved CBIC/
  )
  const unavailable = await refreshSources(catalog, 'test-value', () => response('No passage'))
  assert.ok(Object.values(unavailable.sources).every(x => x.status === 'unmatched' && !x.excerpt))
})

test('extracts DRC-01, GSTR-3A, and DRC-01A passages and deduplicates shared URLs', async () => {
  const actMd = `
    46. Notice to return defaulters.— Where a registered person fails to furnish a return under section 39, a notice shall be issued within fifteen days.
    73. Determination of tax not paid or short paid for any reason other than fraud.— (5) The person chargeable with tax may, before service of notice under sub-section (1), pay tax.
    74. Determination of tax not paid or short paid by reason of fraud.— (5) The person chargeable with tax may, before service of notice under sub-section (1), pay tax with fifteen per cent penalty.
  `
  assert.ok(
    extractEvidence('gstr3a-sec46', actMd)?.excerpt.includes('46. Notice to return defaulters')
  )
  assert.ok(extractEvidence('drc01-sec73', actMd)?.excerpt.includes('73. Determination of tax'))
  assert.ok(extractEvidence('drc01-sec74', actMd)?.excerpt.includes('74. Determination of tax'))
  assert.ok(extractEvidence('drc01a-sec73-5', actMd)?.excerpt.includes('(5) The person chargeable'))
  assert.ok(extractEvidence('drc01a-sec74-5', actMd)?.excerpt.includes('fifteen per cent'))

  const sharedCatalog = [
    { id: 'drc01-sec74', url: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf' },
    { id: 'drc01-sec73', url: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf' },
    { id: 'gstr3a-sec46', url: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf' },
  ]
  let calls = 0
  const result = await refreshSources(sharedCatalog, 'test-value', () => {
    calls++
    return response(actMd)
  })
  assert.equal(calls, 1)
  assert.equal(result.sources['drc01-sec74'].status, 'matched')
  assert.equal(result.sources['drc01-sec73'].status, 'matched')
  assert.equal(result.sources['gstr3a-sec46'].status, 'matched')
})
