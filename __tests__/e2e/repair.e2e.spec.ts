import { test, expect } from '@playwright/test'
import fs from 'node:fs/promises'
test('draft stays with the submitted notice through copy and download', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const editor = page.getByTestId('notice-input-textarea')
  for (const ref of ['Synthetic-A', 'Synthetic-B']) {
    await editor.fill('FORM GST ASMT-10\nReference No: ' + ref + '\nInterest: Rs 12.5')
    await page.getByTestId('analyze-notice-btn').click()
    await page.getByTestId('privacy-confirm').click()
    await page.getByTestId('show-interest-excerpt-btn').click()
    await expect(page.locator('#interest-excerpt-panel mark')).toHaveText('Interest: Rs 12.5')
    await page.getByTestId('tab-en').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByTestId('tab-hi')).toBeFocused()
    const opener = page.getByTestId('open-draft-modal-btn')
    await opener.click()
    const notes = page.getByTestId('user-notes-input')
    await expect(notes).toHaveValue('')
    if (ref.endsWith('A')) {
      await notes.fill('Confirmed A-only fact')
      await page.route(
        '**/api/draft-reply',
        route => route.fulfill({ status: 503, json: { error: 'synthetic outage' } }),
        { times: 1 }
      )
      await page.getByTestId('generate-draft-btn').click()
      await page.getByTestId('privacy-confirm').click()
      await expect(page.getByRole('dialog').getByRole('alert')).toContainText('try again')
      await expect(notes).toHaveValue('Confirmed A-only fact')
    }
    await page.getByTestId('generate-draft-btn').click()
    if (ref.endsWith('A')) await page.getByTestId('privacy-confirm').click()
    const body = await page.getByTestId('draft-reply-text').innerText()
    expect(body).toContain(ref)
    expect(body).toContain('requires factual review')
    expect(body).not.toMatch(/liabilities have been discharged|reporting delays|Annexure 1/)
    if (ref.endsWith('B')) expect(body).not.toContain('A-only')
    await page.getByTestId('copy-reply-btn').click()
    expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(
      body.replace(/\r\n/g, '\n')
    )
    const download = page.waitForEvent('download')
    await page.getByText('Download .txt').click()
    expect(await fs.readFile((await (await download).path())!, 'utf8')).toBe(body)
    await page.keyboard.press('Escape')
    await expect(opener).toBeFocused()
  }
  await openerFailure()
  async function openerFailure() {
    await page.getByTestId('open-draft-modal-btn').click()
    await page.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(Error('denied')) },
      })
    )
    await page.getByTestId('copy-reply-btn').click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Copy failed')
  }
})

test('production parser worker accepts a digital page and refuses the mixed document', async ({
  request,
}) => {
  for (const [file, status] of [
    ['digital', 200],
    ['mixed', 422],
  ] as const) {
    const res = await request.post('/api/parse-pdf', {
      multipart: {
        file: {
          name: 'fixture.pdf',
          mimeType: 'application/pdf',
          buffer: await fs.readFile('__tests__/fixtures/' + file + '.pdf'),
        },
      },
    })
    expect(res.status()).toBe(status)
    if (status === 200) expect((await res.json()).text).toContain('Synthetic cover')
    else expect((await res.json()).error).toContain('Incomplete')
  }
})

test('mobile upload shows the complete extraction warning with a long filename', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/')
  await page.getByTestId('pdf-file-input').setInputFiles({
    name: 'synthetic-notice-with-a-long-name-to-exercise-the-warning-layout.pdf',
    mimeType: 'application/pdf',
    buffer: await fs.readFile('__tests__/fixtures/digital.pdf'),
  })
  const warning = page.getByTestId('extraction-warning')
  await expect(warning).toBeVisible()
  await expect(warning).toHaveText('Check every page; partial text or images may be missing.')
  const fits = await warning.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return (
      rect.left >= 0 &&
      rect.right <= window.innerWidth &&
      el.scrollHeight <= el.clientHeight &&
      getComputedStyle(el).whiteSpace === 'normal'
    )
  })
  expect(fits).toBe(true)
})
