import { test, expect, type Page, type TestInfo } from '@playwright/test'

async function syntheticPhoto(page: Page, blank = false, format = 'png') {
  const base64 = await page.evaluate(
    ({ blank, format }) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1250
      canvas.height = 880
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      if (!blank) {
        ctx.fillStyle = 'black'
        ctx.font = '46px Arial, sans-serif'
        const lines = [
          'FORM GST ASMT-10',
          'Notice date: 18/08/2025',
          'Tax demand: Rs 42,000.50',
          'Interest: Rs 300.00',
          'Total stated demand: Rs 42,300.50',
          'Section 61 and Rule 99',
          'Reply within 30 days of receipt.',
          'Documents required: synthetic purchase ledger.',
        ]
        lines.forEach((line, i) => ctx.fillText(line, 55, 70 + 78 * i))
      }
      return canvas.toDataURL('image/' + format).split(',')[1]!
    },
    { blank, format }
  )
  return {
    name: `synthetic-${blank ? 'blank' : 'scan'}.${format}`,
    mimeType: 'image/' + format,
    buffer: Buffer.from(base64, 'base64'),
  }
}

async function evidence(page: Page, info: TestInfo, name: string, selector?: string) {
  const path = info.outputPath(name + '.png')
  if (selector)
    await page.locator(selector).screenshot({ path, animations: 'disabled', timeout: 10000 })
  else await page.screenshot({ path, animations: 'disabled' })
  await info.attach(name, { path, contentType: 'image/png' })
}

for (const theme of ['light', 'dark'] as const) {
  for (const width of [390, 1280]) {
    test(`on-device OCR, correction and network guard at ${width}px in ${theme}`, async ({
      page,
    }, info) => {
      test.setTimeout(90000)
      await page.setViewportSize({ width, height: 950 })
      await page.addInitScript(theme => {
        localStorage.setItem('theme', theme)
      }, theme)
      const post: string[] = []
      page.on('request', request => {
        if (request.method() === 'POST') post.push(request.url())
      })
      await page.goto('/')
      const upload = page.getByRole('button', { name: 'Upload a PDF or photo' })
      await upload.focus()
      await expect(upload).toBeFocused()
      if (width === 1280 && theme === 'light') {
        await evidence(page, info, '01-upload', '[data-testid=upload-pdf-btn]')
      }
      const chooser = page.waitForEvent('filechooser')
      await upload.press('Enter')
      await (await chooser).setFiles(await syntheticPhoto(page))
      await expect(
        page.getByRole('heading', { name: 'Check these important details' })
      ).toBeVisible({ timeout: 60000 })
      await expect(page.locator('html')).toHaveClass(
        theme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b).*$/
      )
      const amount = page.getByRole('textbox', { name: 'Tax demand', exact: true })
      await expect(amount).toHaveValue('Rs 42,000.50')
      await amount.fill('Rs 42,001.50')
      await expect(page.getByTestId('scan-review-alerts')).toContainText(
        'Itemized amounts do not add up'
      )
      const field = amount.locator('..')
      await field.getByRole('button', { name: 'View on page' }).click()
      await expect(page.getByTestId('scan-source-highlight')).toBeVisible()
      await expect(page.locator('#scan-source-preview')).toBeFocused()
      await evidence(page, info, '02-source-highlight', '#scan-source-preview')
      const details = page.getByText('View or edit all extracted text', { exact: true })
      await details.click()
      const text = page.locator('#scan-full-1')
      await expect(text).toHaveValue(/Tax demand: Rs 42,001\.50/)
      await expect(text).not.toHaveValue(/Tax demand: Rs 42,000\.50/)
      await expect(page.getByRole('button', { name: 'Continue to privacy review' })).toBeDisabled()
      await expect(page.getByTestId('analyze-notice-btn')).toHaveCount(0)
      await details.click()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(overflow).toBe(false)
      await field.scrollIntoViewIfNeeded()
      await evidence(page, info, '03-corrections')
      expect(post).toEqual([])
      await page.getByRole('checkbox').last().check()
      await page.getByRole('button', { name: 'Continue to privacy review' }).click()
      await expect(page.getByTestId('privacy-preview')).toContainText('Tax demand: Rs 42,001.50')
      expect(post).toEqual([])
      const request = page.waitForRequest('**/api/analyze')
      const preview = await page.getByTestId('privacy-preview').textContent()
      await page.getByTestId('privacy-confirm').click()
      expect((await request).postDataJSON().noticeText).toBe(preview)
      await expect(page.getByTestId('receipt-summary')).toBeVisible()
    })
  }
}

test('empty image is flagged and never sent for analysis; removing it restores paste', async ({
  page,
}, info) => {
  test.setTimeout(90000)
  const post: string[] = []
  page.on('request', request => {
    if (request.method() === 'POST') post.push(request.url())
  })
  await page.goto('/')
  await page.getByTestId('pdf-file-input').setInputFiles(await syntheticPhoto(page, true))
  await expect(page.getByTestId('scan-review-alerts')).toContainText('couldn’t read enough', {
    timeout: 60000,
  })
  await expect(page.getByTestId('analyze-notice-btn')).toHaveCount(0)
  await evidence(page, info, '04-unreadable', '[data-testid=scan-review-alerts]')
  await page.getByRole('button', { name: 'Remove file' }).click()
  await expect(page.getByTestId('notice-input-textarea')).toBeVisible()
  expect(post).toEqual([])
})

test('shows progress and cancels a pending worker before replacement', async ({ page }, info) => {
  await page.goto('/')
  const sample = await syntheticPhoto(page)
  let unblock!: () => void
  const gate = new Promise<void>(resolve => {
    unblock = resolve
  })
  await page.route('**/ocr-v1/ocr-controller.js', async route => {
    await gate
    await route.continue().catch(() => {})
  })
  try {
    await page.getByTestId('pdf-file-input').setInputFiles(sample)
    await expect(
      page.getByRole('status').filter({ hasText: 'Preparing OCR language files' })
    ).toBeVisible()
    await evidence(
      page,
      info,
      '05-progress',
      '[role=status]:has-text("Preparing OCR language files")'
    )
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(page.getByTestId('notice-input-textarea')).toBeVisible()
    await page.getByTestId('pdf-file-input').setInputFiles({
      name: 'synthetic-replacement.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('FORM GST ASMT-10\nSynthetic replacement notice.'),
    })
    await page.getByTestId('privacy-back').click()
    await expect(page.getByTestId('notice-input-textarea')).toHaveValue(
      /Synthetic replacement notice/
    )
    await expect(page.getByTestId('upload-success-pill')).toContainText('synthetic-replacement.txt')
    await expect(page.getByTestId('scan-review')).toHaveCount(0)
  } finally {
    unblock()
  }
})

async function layeredPdf(page: Page, imageSize: 'body' | 'logo', userUnit = 1) {
  const { buffer: jpg } = await syntheticPhoto(page, false, 'jpeg')
  const text =
    imageSize === 'body'
      ? '(This is a synthetic PDF document) Tj 0 -25 Td (Header text only, see image below) Tj'
      : '(FORM GST ASMT-10) Tj 0 -25 Td (Notice date: 18/08/2025) Tj 0 -25 Td (Tax demand: Rs 42,000.50) Tj'
  const matrix = imageSize === 'body' ? '540 0 0 380 32 300' : '55 0 0 39 525 708'
  const stream = Buffer.from(`BT /F1 18 Tf 40 770 Td ${text} ET\nq ${matrix} cm /Img Do Q\n`)
  const pdfStream = (dict: string, data: Buffer) =>
    Buffer.concat([
      Buffer.from(`<< ${dict} /Length ${data.length} >>\nstream\n`),
      data,
      Buffer.from('\nendstream'),
    ])
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Count 1 /Kids [3 0 R] >>'),
    Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /UserUnit ${userUnit} /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> /XObject << /Img 6 0 R >> >> >>`
    ),
    pdfStream('', stream),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    pdfStream(
      '/Type /XObject /Subtype /Image /Width 1250 /Height 880 /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /DCTDecode',
      jpg
    ),
  ]
  const parts = [Buffer.from('%PDF-1.4\n')]
  const offsets = objects.map((obj, i) => {
    const offset = parts.reduce((sum, part) => sum + part.length, 0)
    parts.push(Buffer.from(`${i + 1} 0 obj\n`), obj, Buffer.from('\nendobj\n'))
    return offset.toString().padStart(10, '0') + ' 00000 n \n'
  })
  const xref = parts.reduce((sum, part) => sum + part.length, 0)
  parts.push(
    Buffer.from(
      `xref\n0 7\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
    )
  )
  return {
    name: `synthetic-${imageSize}.pdf`,
    mimeType: 'application/pdf',
    buffer: Buffer.concat(parts),
  }
}

test('a selectable header does not bypass OCR for a scanned PDF with a custom user unit', async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.goto('/')
  const fixture = await layeredPdf(page, 'body', 2)
  const outbound: string[] = []
  const origin = new URL(page.url()).origin
  page.on('request', request => {
    const target = new URL(request.url())
    if (target.protocol === 'blob:') return
    if (request.method() !== 'GET' || target.origin !== origin) outbound.push(request.url())
  })
  await page.getByTestId('pdf-file-input').setInputFiles(fixture)
  await expect(page.getByTestId('scan-review')).toBeVisible({ timeout: 60000 })
  await expect(page.getByRole('button', { name: 'Continue to privacy review' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Tax demand', exact: true })).toHaveValue(
    'Rs 42,000.50'
  )
  expect(outbound).toEqual([])
})

test('a digital PDF with a small logo retains review, but edits require masking', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByTestId('pdf-file-input').setInputFiles(await layeredPdf(page, 'logo'))
  await expect(page.getByTestId('scan-review')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue to privacy review' })).toBeVisible()
  const amount = page.getByRole('textbox', { name: 'Tax demand', exact: true })
  await expect(amount).toHaveValue('Rs 42,000.50')
  await amount.fill('Rs 42,001.50')
  await page.getByRole('button', { name: 'Continue to privacy review' }).click()
  await expect(page.getByTestId('privacy-preview')).toContainText('Rs 42,001.50')
  await expect(page.getByTestId('privacy-dialog')).toBeVisible()
})
