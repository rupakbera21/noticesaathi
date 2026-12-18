import { expect, test } from '@playwright/test'
import fs from 'node:fs/promises'

const gstin = '07TESTU9999R1Z9'
const name = 'Canary Synthetic Traders'
const reference = 'SYNTHETIC-PRIVACY-001'
const source = `FORM GST ASMT-10\nGSTIN: ${gstin}\nTrade Name: ${name}\nReference No: ${reference}\nNotice date: 18/08/2025\nTax demand: Rs 42,001.50\nSection 61 and Rule 99\nReply within 30 days of receipt.`

test('approved text, notes, audio and export refresh stay masked while local copies restore details', async ({
  page,
}) => {
  const bodies: { url: string; body: string }[] = []
  page.on('request', r => {
    if (r.method() === 'POST') bodies.push({ url: r.url(), body: r.postData() ?? '' })
  })
  // Synthetic audio failure exercises the boundary without making a paid provider call.
  await page.route('**/api/tts', route =>
    route.fulfill({ status: 503, json: { error: 'synthetic outage' } })
  )
  await page.route('**/api/analyze', async route => {
    const response = await route.fetch()
    const data = await response.json()
    const maskedExplanation =
      'Dear ' +
      data.notice.taxpayerTradeName +
      ', GSTIN ' +
      data.notice.taxpayerGstin +
      '. Check Section 61.'
    await route.fulfill({
      response,
      json: {
        ...data,
        explanation: maskedExplanation,
        explanations: { en: maskedExplanation, hi: maskedExplanation, bn: maskedExplanation },
      },
    })
  })
  await page.goto('/')
  await page.getByTestId('pdf-file-input').setInputFiles({
    name: 'private-synthetic.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(source),
  })
  await expect(page.getByTestId('privacy-preview')).toBeVisible()
  const preview = await page.getByTestId('privacy-preview').textContent()
  expect(bodies).toEqual([])
  for (const value of [gstin, name, reference]) expect(preview).not.toContain(value)
  const sent = page.waitForRequest('**/api/analyze')
  await page.getByTestId('privacy-confirm').click()
  expect((await sent).postDataJSON()).toEqual({
    noticeText: preview,
    language: 'en',
    processing: 'rules',
  })
  await expect(page.getByTestId('taxpayer-gstin')).toHaveText(gstin)
  await expect(page.getByTestId('explanation-content')).toContainText(name)
  await page.getByTestId('listen-explanation-btn').click()
  await page.getByTestId('confirm-cloud-audio-btn').click()
  await expect(page.getByTestId('audio-error-state')).toBeVisible()
  expect(bodies.find(r => r.url.endsWith('/api/tts'))?.body).toContain('[NAME_1]')
  await page.getByTestId('open-draft-modal-btn').click()
  await page
    .getByTestId('user-notes-input')
    .fill(`Please contact canary@example.test about ${gstin}.`)
  const draftsBefore = bodies.filter(r => r.url.endsWith('/api/draft-reply')).length
  await page.getByTestId('generate-draft-btn').click()
  await expect(page.getByTestId('privacy-preview')).not.toContainText('canary@example.test')
  expect(bodies.filter(r => r.url.endsWith('/api/draft-reply'))).toHaveLength(draftsBefore)
  const approvedNotes = await page.getByTestId('privacy-preview').textContent()
  const draftRequest = page.waitForRequest('**/api/draft-reply')
  await page.getByTestId('privacy-confirm').click()
  expect((await draftRequest).postDataJSON().userNotes).toBe(approvedNotes)
  await expect(page.getByTestId('draft-reply-text')).toContainText(gstin)
  await page.getByTestId('close-modal-btn').click()
  await page.getByTestId('open-export-modal-btn').click()
  await expect(page.getByTestId('review-trade-name-input')).toHaveValue(name)
  await page.getByTestId('review-trade-name-input').fill('Edited Synthetic Business')
  await page.getByRole('button', { name: 'Refresh Structured Draft' }).click()
  await expect
    .poll(() => bodies.filter(r => r.url.endsWith('/api/draft-reply')).length)
    .toBe(draftsBefore + 2)
  for (const request of bodies) {
    for (const value of [
      gstin,
      name,
      reference,
      'canary@example.test',
      'Edited Synthetic Business',
    ])
      expect(request.body).not.toContain(value)
    expect(request.body).not.toContain('mapping')
  }
  await page.getByTestId('confirm-personal-details-checkbox').check()
  const download = page.waitForEvent('download')
  await page.getByTestId('download-txt-btn').click()
  const plain = await fs.readFile((await (await download).path())!, 'utf8')
  expect(plain).toContain('Edited Synthetic Business')
  expect(plain).toContain(gstin)
  await page.getByTestId('mask-personal-details-checkbox').check()
  await expect(page.getByTestId('download-txt-btn')).toBeDisabled()
  await page.getByTestId('confirm-personal-details-checkbox').check()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByTestId('copy-summary-btn').click()
  const masked = await page.evaluate(() => navigator.clipboard.readText())
  expect(masked).not.toContain(gstin)
  expect(masked).not.toContain('Edited Synthetic Business')
})

test('editing or replacing a notice requires a fresh review and drops the previous mapping', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByTestId('notice-input-textarea').fill(source)
  await page.getByTestId('analyze-notice-btn').click()
  await page.getByTestId('privacy-confirm').click()
  await expect(page.getByTestId('taxpayer-gstin')).toHaveText(gstin)
  await page.getByTestId('edit-notice-btn').click()
  await page
    .getByTestId('notice-input-textarea')
    .fill('FORM GST ASMT-10\nTax demand: Rs 99\nSection 61 and Rule 99')
  await expect(page.getByTestId('analysis-results')).toHaveCount(0)
  await page.getByTestId('analyze-notice-btn').click()
  await expect(page.getByTestId('privacy-preview')).not.toContainText('[GSTIN_1]')
  await page.getByTestId('privacy-confirm').click()
  await expect(page.getByTestId('taxpayer-gstin')).toHaveText('Not Cited')
})

for (const language of ['hi', 'bn'] as const) {
  test(`manual masking and review keyboard controls work in ${language}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await page.getByTestId('language-select').selectOption(language)
    await page
      .getByTestId('notice-input-textarea')
      .fill(source + '\nContact person Unlabelled Synthetic Person')
    await page.getByTestId('analyze-notice-btn').click()
    const dialog = page.getByTestId('privacy-dialog')
    await expect(dialog).toHaveAttribute('lang', language)
    await expect(dialog).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByTestId('privacy-confirm')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button').first()).toBeFocused()
    await page.getByTestId('privacy-phrase-input').fill('Unlabelled Synthetic Person')
    await page.getByTestId('privacy-phrase-add').click()
    const preview = await page.getByTestId('privacy-preview').textContent()
    expect(preview).not.toContain('Unlabelled Synthetic Person')
    const request = page.waitForRequest('**/api/analyze')
    await page.getByTestId('privacy-confirm').click()
    expect((await request).postDataJSON()).toEqual({
      noticeText: preview,
      language,
      processing: 'rules',
    })
    await expect(page.getByTestId('taxpayer-gstin')).toHaveText(gstin)
    await expect(page.getByTestId('tab-' + language)).toHaveAttribute('aria-selected', 'true')
  })
}

test('explains a rejected overlapping selection and preserves it for correction', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByTestId('notice-input-textarea').fill('Banana is part of this synthetic notice.')
  await page.getByTestId('analyze-notice-btn').click()
  const notice = page.getByTestId('privacy-notice')
  const hideSelection = page.getByTestId('privacy-hide-selection')
  const select = async (start: number, end: number) =>
    notice.locator('[data-start="0"]').evaluate(
      (element, { start, end }) => {
        const range = document.createRange()
        range.setStart(element.firstChild!, start)
        range.setEnd(element.firstChild!, end)
        const selection = window.getSelection()!
        selection.removeAllRanges()
        selection.addRange(range)
      },
      { start, end }
    )

  await select(1, 4)
  await hideSelection.click()
  await expect(
    page.getByText('Some occurrences could not be hidden. Try selecting a longer phrase.')
  ).toBeVisible()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('ana')
  await expect(page.getByTestId('privacy-preview')).toContainText('Banana')

  await select(0, 6)
  await hideSelection.click()
  await expect(page.getByTestId('privacy-preview')).toContainText('[HIDDEN_1]')
  await expect(
    page.getByText('Some occurrences could not be hidden. Try selecting a longer phrase.')
  ).toHaveCount(0)
  expect(await page.evaluate(() => window.getSelection()?.rangeCount)).toBe(0)
})

test('keeps canary identifiers out of console logs, source-verify payloads, and reset state', async ({
  page,
}) => {
  const canaries = [gstin, name, reference, 'canary.user@example.test', '42 Canary Lane, Pune']
  const consoleMessages: string[] = []
  const postRequests: { url: string; body: string }[] = []

  page.on('console', msg => consoleMessages.push(msg.text()))
  page.on('pageerror', err => consoleMessages.push(err.message))
  page.on('request', req => {
    if (req.method() === 'POST') postRequests.push({ url: req.url(), body: req.postData() ?? '' })
  })

  await page.route('**/api/sources/verify', route =>
    route.fulfill({
      status: 200,
      json: {
        status: 'saved-reference',
        sources: [],
        checkedAt: '2026-01-15T00:00:00.000Z',
      },
    })
  )

  const richSource = `${source}\nAddress: 42 Canary Lane, Pune\nEmail: canary.user@example.test`
  await page.goto('/')
  await page.getByTestId('notice-input-textarea').fill(richSource)
  await page.getByTestId('analyze-notice-btn').click()
  await expect(page.getByTestId('privacy-preview')).toBeVisible()
  expect(postRequests).toEqual([])

  await page.getByTestId('privacy-confirm').click()
  await expect(page.getByTestId('taxpayer-gstin')).toHaveText(gstin)

  // Verify no POST payload (including /api/analyze and /api/sources/verify) or console log leaks canary PII
  for (const req of postRequests) {
    for (const c of canaries) expect(req.body).not.toContain(c)
  }
  for (const msg of consoleMessages) {
    for (const c of canaries) expect(msg).not.toContain(c)
  }

  // Reset via edit-notice-btn and verify second notice has clean state
  await page.getByTestId('edit-notice-btn').click()
  await page
    .getByTestId('notice-input-textarea')
    .fill('FORM GSTR-3A\nSection 46 and Rule 68\nReply within 15 days.')
  await page.getByTestId('analyze-notice-btn').click()
  await expect(page.getByTestId('privacy-preview')).toBeVisible()
  await page.getByTestId('privacy-confirm').click()
  await expect(page.getByTestId('taxpayer-gstin')).toHaveText('Not Cited')
})

test('recipient To block masking preserves fraud allegation and conflicting deadlines end-to-end', async ({
  page,
}) => {
  const noticeText = [
    'FORM GST DRC-01',
    'To,',
    'Neel Traders',
    'The department alleges fraud and wilful suppression of facts.',
    'Tax: Rs 1,000',
    'You are directed to submit your reply by 15/01/2026.',
    'Reply deadline: 28/01/2026',
  ].join('\n')

  await page.goto('/')
  await page.getByTestId('notice-input-textarea').fill(noticeText)
  await page.getByTestId('analyze-notice-btn').click()
  const preview = await page.getByTestId('privacy-preview').textContent()
  expect(preview).not.toContain('Neel Traders')
  expect(preview).toContain('The department alleges fraud and wilful suppression of facts.')
  expect(preview).toContain('You are directed to submit your reply by 15/01/2026.')

  const sent = page.waitForRequest('**/api/analyze')
  await page.getByTestId('privacy-confirm').click()
  const payload = (await sent).postDataJSON()
  expect(payload.noticeText).not.toContain('Neel Traders')
  expect(payload.noticeText).toContain(
    'The department alleges fraud and wilful suppression of facts.'
  )

  await expect(page.getByTestId('deadline-badge-uncertain')).toContainText(
    'Multiple reply deadlines found. Please verify the applicable date on your notice or consult your CA.'
  )
  await expect(page.getByTestId('escalation-card')).toContainText('CRITICAL')
})

for (const vp of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test(`PR #24 regressions E2E (${vp.name}): multiline address, market prose, mixed line, payment extension & reset`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    const postBodies: { url: string; body: string }[] = []
    page.on('request', r => {
      if (r.method() === 'POST') postBodies.push({ url: r.url(), body: r.postData() ?? '' })
    })

    const notice1 = [
      'FORM GST DRC-01',
      'To,',
      'Neel Traders',
      'Sunrise Apartments',
      'Salt Lake',
      'Kolkata 700091',
      'Fraud is alleged in the supply of goods to the local market.',
      'Tax: Rs 5,000',
      'Reply deadline: 15/01/2026, payment due date is extended to 28/01/2026.',
    ].join('\n')

    await page.goto('/')
    await page.getByTestId('notice-input-textarea').fill(notice1)
    await page.getByTestId('analyze-notice-btn').click()

    await expect(page.getByTestId('privacy-preview')).toBeVisible()
    expect(postBodies).toEqual([])
    const preview1 = await page.getByTestId('privacy-preview').textContent()
    for (const pii of ['Neel Traders', 'Sunrise Apartments', 'Salt Lake', 'Kolkata 700091']) {
      expect(preview1).not.toContain(pii)
    }
    expect(preview1).toContain('Fraud is alleged in the supply of goods to the local market.')
    expect(preview1).toContain('15/01/2026')

    const req1 = page.waitForRequest('**/api/analyze')
    await page.getByTestId('privacy-confirm').click()
    const payload1 = (await req1).postDataJSON()
    expect(payload1.noticeText).toBe(preview1)
    await expect(page.getByTestId('escalation-card')).toContainText('CRITICAL')
    await expect(page.getByTestId('deadline-badge')).toContainText('15 Jan 2026')

    // Reset and test mixed address/reply line with conflicting deadlines
    await page.getByTestId('edit-notice-btn').click()
    const notice2 = [
      'FORM GST DRC-01',
      'To,',
      'Neel Traders',
      'Flat 2, Park Road. Submit your reply by 15/01/2026.',
      'Reply deadline: 28/01/2026',
    ].join('\n')
    await page.getByTestId('notice-input-textarea').fill(notice2)
    await page.getByTestId('analyze-notice-btn').click()
    await expect(page.getByTestId('privacy-preview')).toBeVisible()
    const preview2 = await page.getByTestId('privacy-preview').textContent()
    expect(preview2).not.toContain('Neel Traders')
    expect(preview2).not.toContain('Flat 2, Park Road')
    expect(preview2).toContain('Submit your reply by 15/01/2026.')

    const req2 = page.waitForRequest('**/api/analyze')
    await page.getByTestId('privacy-confirm').click()
    expect((await req2).postDataJSON().noticeText).toBe(preview2)
    await expect(page.getByTestId('deadline-badge-uncertain')).toContainText(
      'Multiple reply deadlines found.'
    )
  })

  test(`PR #24 comprehensive E2E (${vp.name}): combined notice, genuine reply extension, malformed total + conflict`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    const postBodies: { url: string; body: string }[] = []
    page.on('request', r => {
      if (r.method() === 'POST') postBodies.push({ url: r.url(), body: r.postData() ?? '' })
    })

    // 1. Combined notice
    const combined = [
      'FORM GST DRC-01',
      'To,',
      'Seaside Test Traders',
      '17 North Road',
      'The Heights',
      'Kolkata 700091',
      'Fraud was not alleged.',
      'Section 61, 50% of the amount was paid.',
      'Tax: Rs 1,000, Interest: Rs 200, Penalty: Rs 50, Total: Rs 1,250.',
      'Reply deadline: 12/03/2026',
      'Payment due date is extended to 24/03/2026.',
    ].join('\n')

    await page.goto('/')
    await page.getByTestId('notice-input-textarea').fill(combined)
    await page.getByTestId('analyze-notice-btn').click()
    await expect(page.getByTestId('privacy-preview')).toBeVisible()
    expect(postBodies).toEqual([])
    const preview1 = await page.getByTestId('privacy-preview').textContent()
    for (const pii of ['Seaside Test Traders', '17 North Road', 'The Heights', 'Kolkata 700091']) {
      expect(preview1).not.toContain(pii)
    }
    expect(preview1).toContain('Fraud was not alleged.')

    const req1 = page.waitForRequest('**/api/analyze')
    await page.getByTestId('privacy-confirm').click()
    expect((await req1).postDataJSON().noticeText).toBe(preview1)
    await expect(page.getByTestId('deadline-badge')).toContainText('12 Mar 2026')
    await expect(page.getByTestId('escalation-card')).toContainText('LOW')

    // 2. Genuine reply extension
    await page.getByTestId('edit-notice-btn').click()
    const extText =
      'FORM GST ASMT-10\nReply deadline: 15/01/2026. The reply deadline is extended to 28/01/2026.'
    await page.getByTestId('notice-input-textarea').fill(extText)
    await page.getByTestId('analyze-notice-btn').click()
    await expect(page.getByTestId('privacy-preview')).toBeVisible()
    await page.getByTestId('privacy-confirm').click()
    await expect(page.getByTestId('deadline-badge')).toContainText('28 Jan 2026')

    // 3. Malformed total with conflicting reply date
    await page.getByTestId('edit-notice-btn').click()
    const malformedConflict =
      'FORM GST DRC-01\nTotal stated demand | 8 O,000\nReply deadline: 15/01/2026.\nReply by 28/01/2026.'
    await page.getByTestId('notice-input-textarea').fill(malformedConflict)
    await page.getByTestId('analyze-notice-btn').click()
    await expect(page.getByTestId('privacy-preview')).toBeVisible()
    await page.getByTestId('privacy-confirm').click()
    await expect(page.getByTestId('deadline-badge-uncertain')).toContainText(
      'Multiple reply deadlines found.'
    )
  })
}
