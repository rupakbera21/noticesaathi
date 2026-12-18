import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

function buildSyntheticPdf(text: string): Buffer {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
  const stream = `BT\n/F1 12 Tf\n72 720 Td\n(${escaped}) Tj\nET\n`
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += obj
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf, 'utf8')
}

test.describe('Sample Notice Library E2E', () => {
  test('browses 104 notices, searches/filters, previews, loads without auto-analyzing, edits, and analyses after privacy review', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    const apiCalls: string[] = []
    page.on('request', req => {
      if (
        req.url().includes('/api/analyze') ||
        req.url().includes('/api/tts') ||
        req.url().includes('/api/sources/verify')
      ) {
        apiCalls.push(req.url())
      }
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')

    // Existing 4 quick-access buttons remain intact + Browse button shows 104
    await expect(page.getByTestId('sample-asmt10-btn')).toBeVisible()
    await expect(page.getByTestId('sample-drc01-btn')).toBeVisible()
    await expect(page.getByTestId('sample-gstr3a-btn')).toBeVisible()
    await expect(page.getByTestId('sample-drc01a-btn')).toBeVisible()
    const browseBtn = page.getByTestId('browse-samples-btn')
    await expect(browseBtn).toContainText('Browse all 104 notices')

    await page.screenshot({ path: test.info().outputPath('desktop-light-button.png') })

    // Open library
    await browseBtn.click()
    await expect(page.getByTestId('sample-library-dialog')).toBeVisible()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 104 of 104 notices'
    )
    await page.screenshot({ path: test.info().outputPath('desktop-light-library.png') })

    // Filter DRC-01 vs DRC-01A
    await page.getByTestId('sample-filter-DRC_01').click()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 32 of 104 notices'
    )
    await page.getByTestId('sample-filter-DRC_01A').click()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 10 of 104 notices'
    )

    // Search
    await page.getByTestId('sample-filter-ALL').click()
    await page.getByTestId('sample-library-search').fill('RFD-08')
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 10 of 104 notices'
    )

    // Preview & verify no analysis/AI/TTS/Olostep requests were fired
    await page.getByTestId('sample-library-item').first().click()
    await expect(page.getByTestId('sample-library-preview')).toBeVisible()
    expect(apiCalls).toEqual([])

    // Use this notice
    await page.getByTestId('sample-library-use-btn').click()
    await expect(page.getByTestId('sample-library-dialog')).toHaveCount(0)
    await expect(page.getByTestId('selected-library-sample-badge')).toBeVisible()
    expect(apiCalls).toEqual([])

    // Edit loaded sample and go through mandatory privacy review
    const textarea = page.getByTestId('notice-input-textarea')
    const loadedVal = await textarea.inputValue()
    expect(loadedVal).toContain('RFD-08')
    await textarea.fill(`${loadedVal}\nAdditional taxpayer note.`)

    await page.getByTestId('analyze-notice-btn').click()
    await expect(page.getByTestId('privacy-preview')).toBeVisible()
    expect(apiCalls).toEqual([])

    const previewText = await page.getByTestId('privacy-preview').textContent()
    const sent = page.waitForRequest('**/api/analyze')
    await page.getByTestId('privacy-confirm').click()
    expect((await sent).postDataJSON().noticeText).toBe(previewText)
    await expect(page.getByTestId('receipt-summary')).toBeVisible()

    // Selecting another notice with existing input triggers replace confirmation: test Keep current + Replace
    await browseBtn.click()
    await page.getByTestId('sample-library-use-btn').click()
    await expect(page.getByTestId('sample-library-confirm-replace')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('desktop-light-overwrite.png') })
    await page.getByRole('button', { name: 'Keep current' }).click()
    await expect(page.getByTestId('sample-library-confirm-replace')).toHaveCount(0)
    await page.getByTestId('sample-library-close').click()
    await expect(page.getByTestId('receipt-summary')).toBeVisible()

    // Now confirm overwrite and verify stale receipt & official-source state reset
    await browseBtn.click()
    await page.getByTestId('sample-library-use-btn').click()
    await page.getByTestId('sample-library-confirm-replace').click()
    await expect(page.getByTestId('receipt-summary')).toHaveCount(0)

    // Quick sample shows OfficialSourceCheck, while library sample does not mis-associate
    await page.getByTestId('sample-asmt10-btn').click()
    await expect(page.getByTestId('official-source-check')).toBeVisible()
    await browseBtn.click()
    await page.getByTestId('sample-library-search').fill('nonexistent-xyz')
    await expect(page.getByTestId('sample-library-empty')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('desktop-light-empty.png') })
    await page.getByTestId('sample-library-clear-filters').click()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 104 of 104 notices'
    )
    await page.getByTestId('sample-library-use-btn').click()
    await page.getByTestId('sample-library-confirm-replace').click()
    await expect(page.getByTestId('official-source-check')).toHaveCount(0)

    expect(consoleErrors).toEqual([])
  })

  test('error state with retry recovers cleanly and progressive Show more exposes all 104 notices', async ({
    page,
  }) => {
    let failOnce = true
    await page.route('**/api/samples', async route => {
      if (failOnce) {
        failOnce = false
        await route.fulfill({ status: 500, json: { error: 'synthetic error' } })
        return
      }
      await route.continue()
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.getByTestId('browse-samples-btn').click()
    await expect(page.getByTestId('sample-library-error')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('desktop-light-error.png') })
    await page.getByTestId('sample-library-retry').click()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 104 of 104 notices'
    )

    // Progressive loading: click Show more until all 104 are rendered
    while ((await page.getByTestId('sample-library-load-more').count()) > 0) {
      await page.getByTestId('sample-library-load-more').click()
    }
    await expect(page.getByTestId('sample-library-item')).toHaveCount(104)
  })

  for (const vp of [
    { name: 'desktop-1920', width: 1920, height: 1080 },
    { name: 'desktop-1280', width: 1280, height: 800 },
    { name: 'tablet-1024', width: 1024, height: 768 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'mobile-390', width: 390, height: 844 },
    { name: 'mobile-360', width: 360, height: 800 },
    { name: 'mobile-320', width: 320, height: 568 },
  ]) {
    test(`responsive library and dark mode at ${vp.name} with zero horizontal overflow`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/')
      await page.evaluate(() => document.documentElement.classList.add('dark'))

      await page.getByTestId('browse-samples-btn').click()
      await expect(page.getByTestId('sample-library-dialog')).toBeVisible()
      await expect(page.getByTestId('sample-library-count')).toContainText(
        'Showing 104 of 104 notices'
      )

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      )
      expect(overflow).toBe(false)

      if (vp.name === 'mobile-390') {
        await page.screenshot({ path: test.info().outputPath('mobile-dark-library.png') })
        await page.getByTestId('sample-library-item').first().click()
        await expect(page.getByTestId('sample-library-back')).toBeVisible()
        await page.screenshot({ path: test.info().outputPath('mobile-dark-preview.png') })
        await page.getByTestId('sample-library-back').click()
        await expect(page.getByTestId('sample-library-list')).toBeVisible()
      }

      await page.keyboard.press('Escape')
      await expect(page.getByTestId('sample-library-dialog')).toHaveCount(0)
      await expect(page.getByTestId('browse-samples-btn')).toBeFocused()
    })
  }

  test('protects edited PDF scan work across library Keep current and Replace notice (Repair A)', async ({
    page,
  }) => {
    const pdfBytes = buildSyntheticPdf(
      'FORM GST ASMT-10 Notice Date 10/08/2024 Section 61 Tax demand Rs 42000'
    )
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    await page.getByTestId('pdf-file-input').setInputFiles({
      name: 'synthetic-scn.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBytes,
    })

    const fullTranscriptSummary = page
      .locator('[data-testid="scan-review"] details summary')
      .first()
    await expect(fullTranscriptSummary).toBeVisible({ timeout: 15000 })
    await fullTranscriptSummary.click()
    const scanBox = page.locator('#scan-full-1')
    await expect(scanBox).toBeVisible()
    await scanBox.fill('FORM GST ASMT-10 Edited PDF Transcript Rs 42,000')

    // Open library while scan edits exist
    await page.getByTestId('browse-samples-btn').click()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 104 of 104 notices'
    )
    await page.getByTestId('sample-library-use-btn').click()
    await expect(page.getByTestId('sample-library-confirm-replace')).toBeVisible()

    // Keep current preserves edited PDF scan
    await page.getByRole('button', { name: 'Keep current' }).click()
    await page.getByTestId('sample-library-close').click()
    await expect(scanBox).toHaveValue('FORM GST ASMT-10 Edited PDF Transcript Rs 42,000')

    // A quick-sample prompt must also expire on the next scan edit.
    await page.getByTestId('sample-asmt10-btn').click()
    const quickConfirm = page.getByTestId('quick-sample-confirm-replace')
    await expect(quickConfirm).toBeVisible()
    await scanBox.fill('FORM GST ASMT-10 Revised amount Rs 43,000')
    await expect(quickConfirm).toHaveCount(0)
    await expect(scanBox).toHaveValue('FORM GST ASMT-10 Revised amount Rs 43,000')

    // Replace notice clears scan and loads library sample
    await page.getByTestId('browse-samples-btn').click()
    await page.getByTestId('sample-library-use-btn').click()
    await page.getByTestId('sample-library-confirm-replace').click()
    await expect(page.getByTestId('sample-library-dialog')).toHaveCount(0)
    await expect(scanBox).toHaveCount(0)
    await expect(page.getByTestId('notice-input-textarea')).toBeFocused()
    await expect(page.getByTestId('notice-input-textarea')).toHaveValue(/FORM GST ASMT-10/)
  })

  test('resets provider permission on replacement and captures rules vs providers requests (Repair B & C)', async ({
    page,
  }) => {
    const capturedModes: string[] = []
    await page.route('**/api/analyze', async route => {
      const body = route.request().postDataJSON()
      capturedModes.push(body.processing)
      if (body.processing === 'providers') {
        const res = await route.fetch({
          postData: JSON.stringify({ ...body, processing: 'rules' }),
        })
        const json = await res.json()
        await route.fulfill({ response: res, json })
        return
      }
      await route.continue()
    })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')

    const providerCheckbox = page.getByRole('checkbox', { name: /Allow Gemini/i })
    await page.getByTestId('browse-samples-btn').click()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 104 of 104 notices'
    )
    await page.getByTestId('sample-library-use-btn').click()
    await providerCheckbox.check()
    expect(await providerCheckbox.isChecked()).toBe(true)

    // Repair C: start replace on ASMT-10, switch to GSTR-3A -> confirm cancels
    await page.getByTestId('browse-samples-btn').click()
    await page.getByTestId('sample-library-use-btn').click()
    await expect(page.getByTestId('sample-library-confirm-replace')).toBeVisible()
    await page.getByTestId('sample-filter-GSTR_3A').click()
    await expect(page.getByTestId('sample-library-confirm-replace')).toHaveCount(0)

    // Close -> Notice A and providers opt-in survive
    await page.getByTestId('sample-library-close').click()
    expect(await providerCheckbox.isChecked()).toBe(true)

    // Now confirm replace with GSTR-3A -> providers resets to rules
    await page.getByTestId('browse-samples-btn').click()
    await page.getByTestId('sample-filter-GSTR_3A').click()
    await page.getByTestId('sample-library-use-btn').click()
    await page.getByTestId('sample-library-confirm-replace').click()
    expect(await providerCheckbox.isChecked()).toBe(false)
    expect(capturedModes).toEqual([])

    await page.getByTestId('analyze-notice-btn').click()
    await page.getByTestId('privacy-confirm').click()
    await expect(page.getByTestId('receipt-summary')).toBeVisible()
    expect(capturedModes).toEqual(['rules'])

    // Fresh opt-in sends providers
    await providerCheckbox.check()
    await page.getByTestId('analyze-notice-btn').click()
    await page.getByTestId('privacy-confirm').click()
    await expect(page.getByTestId('receipt-summary')).toBeVisible()
    expect(capturedModes).toEqual(['rules', 'providers'])
  })

  test('verifies mobile keyboard focus trap, scrollable preview, opaque IDs, and dark-mode axe contrast (Repairs D, E, F, G)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await page.evaluate(() => document.documentElement.classList.add('dark'))

    // Repair G: initial HTML does not contain internal dataset IDs
    const html = await page.content()
    expect(html).not.toContain('syn-asmt10-001')
    expect(html).not.toContain('syn-drc01-fraud-002')

    await page.getByTestId('browse-samples-btn').click()
    await expect(page.getByTestId('sample-library-count')).toContainText(
      'Showing 104 of 104 notices'
    )

    // Verify all rendered sample IDs are opaque hashes
    const firstId = await page
      .getByTestId('sample-library-item')
      .first()
      .getAttribute('data-sample-id')
    expect(firstId).toMatch(/^sample-[0-9a-f]{32}$/)

    // Repair E: Run AxeBuilder on dark mobile library dialog
    const listAxe = await new AxeBuilder({ page })
      .include('[data-testid="sample-library-dialog"]')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    expect(listAxe.violations).toEqual([])

    // Repair D: Focus Show more and press Tab -> must stay inside dialog
    const showMore = page.getByTestId('sample-library-load-more')
    await showMore.focus()
    await page.keyboard.press('Tab')
    const inDialogAfterTab = await page.evaluate(() =>
      Boolean(
        document
          .querySelector('[data-testid="sample-library-dialog"]')
          ?.contains(document.activeElement)
      )
    )
    expect(inDialogAfterTab).toBe(true)

    // Shift+Tab from Close reaches last visible control in dialog
    await page.getByTestId('sample-library-close').focus()
    await page.keyboard.press('Shift+Tab')
    await expect(showMore).toBeFocused()

    // Mobile row opens preview & focuses scrollable preview; Back restores focus to row
    await page.getByTestId('sample-library-item').first().click()
    const scrollRegion = page.getByTestId('sample-preview-scroll')
    await expect(scrollRegion).toBeFocused()

    // Repair F: PageDown scrolls preview while background stays stationary
    await page.setViewportSize({ width: 320, height: 568 })
    await expect
      .poll(() => scrollRegion.evaluate(el => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(0)
    const winYBefore = await page.evaluate(() => window.scrollY)
    await page.keyboard.press('PageDown')
    await expect.poll(() => scrollRegion.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
    expect(await page.evaluate(() => window.scrollY)).toBe(winYBefore)

    await page.getByTestId('sample-library-back').click()
    await expect(page.getByTestId('sample-library-item').first()).toBeFocused()
  })
})

test('fresh consent is required after replacing text, even with identical form headers', async ({
  page,
  context,
}) => {
  const sent: { processing: string; noticeText: string }[] = []
  await page.route('**/api/analyze', async route => {
    sent.push(route.request().postDataJSON())
    await route.fulfill({ status: 429, json: {} })
  })
  await page.goto('/')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL(page.url()).origin,
  })
  const input = page.getByTestId('notice-input-textarea')
  const consent = page.getByRole('checkbox', { name: /Allow Gemini/i })
  const paste = async (text: string) => {
    await input.focus()
    await page.evaluate(value => navigator.clipboard.writeText(value), text)
    await input.press('ControlOrMeta+a')
    await input.press('ControlOrMeta+v')
    await expect(input).toHaveValue(text)
  }
  const review = async (processing: string) => {
    const count = sent.length
    await page.getByTestId('analyze-notice-btn').click()
    const noticeText = await page.getByTestId('privacy-preview').textContent()
    expect(noticeText?.trim()).toBeTruthy()
    expect(sent).toHaveLength(count)
    await page.getByTestId('privacy-confirm').click()
    await expect(page.getByTestId('error-banner')).toBeVisible()
    expect(sent).toHaveLength(count + 1)
    expect(sent[count]).toMatchObject({ processing, noticeText })
  }
  const other = 'FORM GST DRC-01 Reference DRC/0098 Tax demand INR 23000 issued on 12/05/2025'
  const variants = ['manual', 'clear', 'shared header', 'edited']
  for (const [index, kind] of variants.entries()) {
    await test.step(kind, async () => {
      if (kind !== 'manual') await page.reload()
      expect(sent).toHaveLength(index)
      if (kind === 'manual') await paste('FORM GST ASMT-10 Reference 0123 Tax difference INR 54000')
      else {
        await page.getByTestId('browse-samples-btn').click()
        await page.getByTestId('sample-library-use-btn').click()
      }
      const original = await input.inputValue()
      await consent.check()
      if (kind === 'clear') {
        await input.press('ControlOrMeta+a')
        await input.press('Backspace')
        await expect(consent).not.toBeChecked()
      }
      if (kind === 'edited') {
        await input.press('ControlOrMeta+End')
        await input.pressSequentially(' note')
        await expect(consent).toBeChecked()
      }
      await paste(
        kind === 'shared header'
          ? original.slice(0, 65) + ' Different taxpayer Ref 2222, demand INR 93000'
          : other
      )
      await expect(consent).not.toBeChecked()
      expect(sent).toHaveLength(index)
      await review('rules')
    })
  }
  await consent.check()
  await review('providers')
})

for (const action of ['select row', 'open replacement']) {
  test('search retains keyboard focus after ' + action, async ({ page }) => {
    await page.goto('/')
    await page
      .getByTestId('notice-input-textarea')
      .fill('Existing notice to protect from replacement')
    await page.getByTestId('browse-samples-btn').click()
    if (action === 'select row') await page.getByTestId('sample-library-item').first().click()
    else {
      await page.getByTestId('sample-library-use-btn').click()
      await expect(page.getByTestId('sample-library-confirm-replace')).toBeVisible()
    }
    const search = page.getByTestId('sample-library-search')
    await search.click()
    await page.keyboard.type('Section', { delay: 60 })
    await expect(search).toHaveValue('Section')
    await expect(search).toBeFocused()
    await expect(page.getByTestId('sample-library-confirm-replace')).toHaveCount(0)
    await page.getByTestId('sample-library-use-btn').click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('sample-library-use-btn')).toBeFocused()
  })
}

for (const format of ['txt', 'pdf']) {
  test(
    'completed ' + format + ' upload invalidates an open replacement without losing the upload',
    async ({ page }) => {
      await page.goto('/')
      await page.evaluate(() => {
        const read = File.prototype.arrayBuffer
        File.prototype.arrayBuffer = async function () {
          File.prototype.arrayBuffer = read
          document.body.dataset.readPending = 'yes'
          await new Promise<void>(resolve =>
            window.addEventListener('finish-read', () => resolve(), { once: true })
          )
          return read.call(this)
        }
      })
      const text = 'FORM GST ASMT-10 Notice Date 10/08/2024 Section 61 Tax demand Rs 42000'
      await page.getByTestId('pdf-file-input').setInputFiles({
        name: 'pending.' + format,
        mimeType: format === 'txt' ? 'text/plain' : 'application/pdf',
        buffer: format === 'txt' ? Buffer.from(text) : buildSyntheticPdf(text),
      })
      await page.waitForFunction(() => document.body.dataset.readPending === 'yes')
      await page.getByTestId('browse-samples-btn').click()
      const use = page.getByTestId('sample-library-use-btn')
      const confirm = page.getByTestId('sample-library-confirm-replace')
      await use.click()
      await expect(confirm).toBeVisible()
      await page.evaluate(() => window.dispatchEvent(new Event('finish-read')))
      const result = page.getByTestId(format === 'txt' ? 'upload-success-pill' : 'scan-review')
      await expect(result).toBeVisible({ timeout: 15000 })
      await expect(confirm).toHaveCount(0)
      await expect(page.getByTestId('privacy-dialog')).toHaveCount(0)
      await expect(use).toBeFocused()
      await use.click()
      await expect(confirm).toBeVisible()
      await page.getByRole('button', { name: 'Keep current' }).click()
      await expect(use).toBeFocused()
      await page.getByTestId('sample-library-close').click()
      await expect(result).toBeVisible()
      if (format === 'txt')
        await expect(page.getByTestId('notice-input-textarea')).toHaveValue(text)
    }
  )
}
