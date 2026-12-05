import { expect, Page, test } from '@playwright/test'
import os from 'os'
import path from 'path'

/** Screenshots go outside the repository. */
const SHOTS = process.env['PRIVACY_SHOTS'] ?? path.join(os.tmpdir(), 'noticesaathi-privacy')

const SECRETS = [
  '19ZZZZZ9999Z1Z9',
  'Quokka Synthetic Traders',
  '98765 43210',
  'Nila Placeholderson',
]
const NOTICE = `FORM GST ASMT-10
Reference No: ZZ10/WB/2024/0001
Date: 10/08/2024
GSTIN: 19ZZZZZ9999Z1Z9
Legal Name: M/s Quokka Synthetic Traders
Mobile: +91 98765 43210
Contact person: Nila Placeholderson
Scrutiny of your return under Section 61 revealed a discrepancy.
Tax: Rs 42,000
Interest under Sec 50: Rs 3,500
Total Stated Demand: Rs 45,500
You are requested to furnish an explanation within 30 days of receipt of this notice.`

const noOverflow = (page: Page) =>
  page.evaluate(() => {
    const dialog = document.querySelector('[data-testid="privacy-dialog"]')
    const wide = [document.documentElement, ...(dialog?.querySelectorAll('div,pre') ?? [])]
    return wide.every(el => el.scrollWidth <= el.clientWidth + 1)
  })

function recordRequests(page: Page) {
  const sent: Array<{ url: string; body: string }> = []
  page.on('request', request => {
    if (request.method() === 'POST') {
      sent.push({ url: request.url(), body: request.postData() ?? '' })
    }
  })
  return sent
}

async function hide(page: Page, phrase: string) {
  await page.getByTestId('privacy-phrase-input').fill(phrase)
  await page.getByTestId('privacy-phrase-add').click()
}

for (const theme of ['light', 'dark'] as const) {
  for (const size of [
    { width: 390, height: 844 },
    { width: 1280, height: 900 },
  ]) {
    test(`paste, review, preview and analyze at ${size.width}px in ${theme}`, async ({ page }) => {
      const shot = (name: string) =>
        page.screenshot({ path: path.join(SHOTS, `${name}-${size.width}-${theme}.png`) })
      await page.setViewportSize(size)
      await page.addInitScript(t => localStorage.setItem('theme', t), theme)
      await page.goto('/')
      const sent = recordRequests(page)
      await page.getByTestId('notice-input-textarea').fill(NOTICE)
      await page.getByTestId('analyze-notice-btn').click()
      const dialog = page.getByTestId('privacy-dialog')
      await expect(dialog).toBeVisible()
      expect(sent).toEqual([])
      // The warning that detection can miss details must be readable without scrolling.
      await expect(page.getByText('Automatic detection can miss', { exact: false })).toBeInViewport(
        {
          ratio: 1,
        }
      )
      await shot('1-review')
      await hide(page, 'Nila Placeholderson')
      const preview = page.getByTestId('privacy-preview')
      await expect(preview).toContainText('Contact person: [HIDDEN_1]')
      const expected = await preview.textContent()
      await preview.scrollIntoViewIfNeeded()
      await shot('2-preview')
      expect(await noOverflow(page)).toBe(true)
      await expect(page.getByTestId('privacy-confirm')).toBeInViewport()
      await page.getByTestId('privacy-confirm').click()
      const summary = page.getByTestId('receipt-summary')
      await expect(summary).toBeVisible({ timeout: 15000 })
      expect(sent).toHaveLength(1)
      expect(JSON.parse(sent[0]!.body)).toEqual({ noticeText: expected, language: 'en' })
      for (const secret of SECRETS) expect(sent[0]!.body).not.toContain(secret)
      await expect(page.getByTestId('taxpayer-gstin')).toHaveText('19ZZZZZ9999Z1Z9')
      await expect(page.getByTestId('amount-total')).toHaveText('₹45,500')
      await expect(page.getByTestId('deadline-badge-uncertain')).toBeVisible()
      await summary.scrollIntoViewIfNeeded()
      await shot('3-results')
      expect(await noOverflow(page)).toBe(true)

      await page.getByTestId('open-draft-modal-btn').click()
      await page.getByTestId('user-notes-input').fill('Quokka Synthetic Traders paid in full.')
      await expect(page.getByTestId('notes-preview')).toHaveText('[NAME_1] paid in full.')
      await shot('4-draft-notes')
      await page.getByTestId('generate-draft-btn').click()
      await expect(page.getByTestId('draft-reply-text')).toContainText('19ZZZZZ9999Z1Z9')
      expect(sent).toHaveLength(2)
      for (const secret of SECRETS) expect(sent[1]!.body).not.toContain(secret)

      const stored = await page.evaluate(async () => ({
        local: Object.keys(localStorage),
        session: sessionStorage.length,
        cookie: document.cookie,
        databases: (await indexedDB.databases()).length,
      }))
      expect(stored).toEqual({ local: ['theme'], session: 0, cookie: '', databases: 0 })
      await page.reload()
      await expect(page.getByTestId('notice-input-textarea')).toHaveValue('')
    })
  }
}

test('keyboard toggles a suggestion, focus stays in the dialog and returns on Escape', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByTestId('notice-input-textarea').fill(NOTICE)
  await page.getByTestId('analyze-notice-btn').focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByTestId('privacy-dialog')
  await expect(dialog).toBeFocused()
  const gstin = page.getByRole('button', { name: 'Hide GSTIN: 19ZZZZZ9999Z1Z9' })
  for (let i = 0; i < 12 && !(await gstin.evaluate(e => e === document.activeElement)); i++) {
    await page.keyboard.press('Tab')
  }
  await expect(gstin).toBeFocused()
  await page.screenshot({ path: path.join(SHOTS, '5-keyboard-focus.png') })
  await page.keyboard.press('Space')
  await expect(gstin).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByTestId('privacy-preview')).toContainText('19ZZZZZ9999Z1Z9')
  await page.keyboard.press('Enter')
  await expect(gstin).toHaveAttribute('aria-pressed', 'true')
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab')
    expect(await dialog.evaluate(d => d.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('analyze-notice-btn')).toBeFocused()
})

test('text selected with the mouse can be hidden', async ({ page }) => {
  await page.goto('/')
  await page.getByTestId('notice-input-textarea').fill(NOTICE)
  await page.getByTestId('analyze-notice-btn').click()
  const box = await page.getByTestId('privacy-notice').evaluate(root => {
    for (const element of root.querySelectorAll('[data-start]')) {
      const node = element.firstChild!
      const at = node.textContent!.indexOf('Nila Placeholderson')
      if (at < 0) continue
      element.scrollIntoView({ block: 'center' })
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + 'Nila Placeholderson'.length)
      const rect = range.getBoundingClientRect()
      return { x1: rect.left + 1, x2: rect.right - 1, y: rect.top + rect.height / 2 }
    }
    return null
  })
  await page.mouse.move(box!.x1, box!.y)
  await page.mouse.down()
  await page.mouse.move(box!.x2, box!.y, { steps: 12 })
  await page.mouse.up()
  await page.getByTestId('privacy-hide-selection').click()
  await expect(page.getByTestId('privacy-preview')).toContainText('Contact person: [HIDDEN_1]')
})

test('an uploaded text file goes through the same review, in Bengali on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByTestId('language-select').selectOption('bn')
  await expect(page.getByTestId('upload-privacy-note')).toHaveAttribute('lang', 'bn')
  await page.screenshot({ path: path.join(SHOTS, '6-upload-note-390.png') })
  const sent = recordRequests(page)
  await page.getByTestId('pdf-file-input').setInputFiles({
    name: 'synthetic.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(NOTICE),
  })
  await expect(page.getByTestId('upload-success-pill')).toBeVisible()
  expect(sent.map(r => new URL(r.url).pathname)).toEqual(['/api/parse-pdf'])
  await page.getByTestId('analyze-notice-btn').click()
  await expect(page.getByTestId('privacy-preview')).toContainText('GSTIN: [GSTIN_1]')
  await page.screenshot({ path: path.join(SHOTS, '7-review-bengali-390.png') })
  expect(await noOverflow(page)).toBe(true)
  await page.getByTestId('privacy-confirm').click()
  await expect(page.getByTestId('receipt-summary')).toBeVisible({ timeout: 15000 })
  expect(sent).toHaveLength(2)
  for (const secret of SECRETS.slice(0, 3)) expect(sent[1]!.body).not.toContain(secret)
})
