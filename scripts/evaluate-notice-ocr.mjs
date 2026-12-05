/** Run against a locally built NoticeSaathi server. Inputs are synthetic only. */
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'

const fixtureDir = process.argv[2]
const output = process.argv[3]
if (!fixtureDir || !output) {
  throw new Error('Usage: node scripts/evaluate-notice-ocr.mjs <fixture-dir> <output-dir>')
}
const base = process.env['OCR_BASE_URL'] ?? 'http://localhost:3000'
const executablePath = process.env['OCR_BROWSER_PATH']
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
mkdirSync(output, { recursive: true })

const samples = [
  ['digital.pdf', 'en', 'digital'],
  ['scanned.pdf', 'en', 'scan'],
  ['mixed.pdf', 'en', 'mixed'],
  ['notice-en.png', 'en', 'scan'],
  ['notice-en.png', 'en', 'warm'],
  ['notice-hi.png', 'hi', 'scan'],
  ['notice-bn.png', 'bn', 'scan'],
  ['notice.webp', 'en', 'scan'],
  ['rotated.jpg', 'en', 'rotate'],
  ['table.png', 'en', 'table'],
  ['blurred.png', 'en', 'limited'],
  ['unreadable.png', 'en', 'limited'],
  ['password.pdf', 'en', 'error'],
  ['too-many.pdf', 'en', 'error'],
  ['corrupt.pdf', 'en', 'error'],
]
const digits = value =>
  value.replace(/[०-९০-৯]/g, d => String(d.codePointAt(0) - (d >= '০' ? '০' : '०').codePointAt(0)))
const normalize = value =>
  digits(value)
    .replace(/^(?:Rs\.?|₹|INR)\s*/i, '')
    .trim()
const labels = {
  en: ['Notice form', 'Issue date', 'Tax demand', 'Total stated demand'],
  hi: ['नोटिस फ़ॉर्म', 'जारी करने की तारीख', 'कर की माँग', 'बताई गई कुल माँग'],
  bn: ['নোটিশের ফর্ম', 'জারির তারিখ', 'কর দাবি', 'উল্লেখিত মোট দাবি'],
}
const expected = ['ASMT-10', '18/08/2025', '42,000.50', '42,300.50']
const data = []
const shared = await browser.newContext({ viewport: { width: 1280, height: 960 } })

function captureNetwork(page, result) {
  page.on('request', request => {
    if (
      request.method() === 'POST' ||
      (!request.url().startsWith(base) && !request.url().startsWith('blob:'))
    ) {
      result.outbound.push([request.method(), request.url()])
    }
  })
  page.on('pageerror', error => result.errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' || /content security policy/i.test(message.text()))
      result.errors.push(message.text().slice(0, 220))
  })
}

for (const [file, language, type] of samples) {
  const fresh = type !== 'warm' && !(type === 'scan' && file === 'notice-en.png')
  const context = fresh
    ? await browser.newContext({ viewport: { width: 1280, height: 960 } })
    : shared
  const page = await context.newPage()
  const result = {
    file,
    language,
    type,
    context: fresh ? 'fresh' : 'shared',
    seconds: 0,
    outbound: [],
    errors: [],
  }
  captureNetwork(page, result)
  let started = performance.now()
  try {
    await page.goto(base)
    await page.locator('#language-select').selectOption(language)
    await page.locator('#notice-ocr-language').selectOption(language)
    started = performance.now()
    await page.getByTestId('pdf-file-input').setInputFiles(join(fixtureDir, file))
    await page
      .getByTestId('scan-review')
      .or(page.getByTestId('upload-read-error'))
      .waitFor({ timeout: 125_000 })
    result.seconds = Number(((performance.now() - started) / 1000).toFixed(2))
    if (await page.getByTestId('upload-read-error').count()) {
      result.status = 'error'
      result.detail = await page.getByTestId('upload-read-error').textContent()
    } else {
      result.status = (await page
        .getByTestId('scan-review')
        .getByText(/couldn’t read enough/i)
        .count())
        ? 'unreadable'
        : 'review'
      result.digitalEnabled =
        (await page.getByRole('button', { name: 'Use digital PDF text' }).count()) > 0
      result.pageCount = await page
        .locator('#scan-source-preview select')
        .first()
        .locator('option')
        .count()
      if (type === 'rotate') {
        const rotation = performance.now()
        await page.getByRole('button', { name: 'Rotate 90° and retry' }).click()
        await page.getByRole('button', { name: 'Rotate 90° and retry' }).waitFor()
        await page.waitForFunction(
          () =>
            !document.querySelector('button[disabled]') ||
            [...document.querySelectorAll('button')].some(
              b => b.textContent?.includes('Rotate 90°') && !b.disabled
            ),
          undefined,
          { timeout: 125_000 }
        )
        result.retrySeconds = Number(((performance.now() - rotation) / 1000).toFixed(2))
      }
      result.fields = []
      for (const [i, label] of labels[language].entries()) {
        const field = page.getByLabel(label, { exact: true }).first()
        const val = (await field.count()) ? await field.inputValue() : null
        result.fields.push({ label, val, exact: val !== null && normalize(val) === expected[i] })
      }
      result.rawSnippets = await page
        .locator('[id^=scan-full-]')
        .evaluateAll(els => els.map(e => e.value.slice(0, 1200)))
    }
  } catch (error) {
    result.status = 'runner-error'
    result.seconds = Number(((performance.now() - started) / 1000).toFixed(2))
    result.detail = String(error).slice(0, 500)
  }
  data.push(result)
  console.log(JSON.stringify(result))
  await page.close()
  if (fresh) await context.close()
}

await shared.close()
writeFileSync(
  join(output, 'evaluation.json'),
  JSON.stringify({ browser: browser.version(), samples: data }, null, 2)
)
await browser.close()
