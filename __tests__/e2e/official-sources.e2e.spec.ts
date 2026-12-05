import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark'] as const) {
  test(`ASMT-10 official evidence is readable at 360px in ${theme} without sending a notice`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme)
    await page.goto('/')
    const calls: string[] = []
    page.on('request', request => {
      if (request.method() !== 'GET' || request.url().includes('api.olostep.com')) {
        calls.push(request.url())
      }
    })
    await page.getByTestId('sample-asmt10-btn').click()
    const panel = page.getByTestId('official-source-check')
    await panel.locator('summary').first().click()
    await expect(panel.getByText('Public source check only.', { exact: false })).toBeVisible()
    await expect(panel.getByText(/references differ/)).toBeVisible()
    await expect(panel.getByRole('link')).toHaveCount(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    expect(calls).toEqual([])
    await panel.screenshot({
      path: info.outputPath('saved-source-evidence.png'),
      animations: 'disabled',
    })
  })
}

test('uses a timestamped fetched snapshot and treats a broken file as a saved-reference fallback', async ({
  page,
}) => {
  const fetchedAt = new Date().toISOString()
  await page.route('**/asmt10-sources.json', route =>
    route.fulfill({
      json: {
        version: 1,
        checkedAt: fetchedAt,
        sources: {
          'cbic-web-copy': {
            status: 'matched',
            fetchedAt,
            excerpt: 'Test excerpt A',
            daysMentioned: 15,
          },
          'cbic-2019-copy': {
            status: 'matched',
            fetchedAt,
            excerpt: 'Test excerpt B',
            daysMentioned: 30,
          },
        },
      },
    })
  )
  await page.goto('/')
  await page.getByTestId('sample-asmt10-btn').click()
  const panel = page.getByTestId('official-source-check')
  await panel.locator('summary').first().click()
  await expect(panel.getByText(/fetched versions differ/)).toBeVisible()
  await expect(panel.getByText('Test excerpt B')).toBeVisible()
  await expect(panel.getByText(/Fetched via Olostep/)).toHaveCount(2)
  await page.unroute('**/asmt10-sources.json')
  await page.route('**/asmt10-sources.json', route => route.fulfill({ status: 503 }))
  await page.reload()
  await page.getByTestId('sample-asmt10-btn').click()
  await panel.locator('summary').first().click()
  await expect(panel.getByText(/snapshot did not load/)).toBeVisible()
  await expect(panel.getByText(/Saved references differ/)).toBeVisible()
})

test('keyboard can open and close evidence and reach official links in order', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/')
  await page.getByTestId('sample-asmt10-btn').click()
  const panel = page.getByTestId('official-source-check')
  const summary = panel.locator('summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(panel).toHaveAttribute('open', '')
  await page.keyboard.press('Tab')
  await expect(panel.getByRole('link').first()).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(summary).toBeFocused()
  await page.keyboard.press('Space')
  await expect(panel).not.toHaveAttribute('open', '')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

for (const theme of ['light', 'dark'] as const) {
  test(`source-link color contrast and layout at 1280px in ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.addInitScript(theme => localStorage.setItem('theme', theme), theme)
    await page.goto('/')
    await page.getByTestId('sample-asmt10-btn').click()
    const panel = page.getByTestId('official-source-check')
    await panel.locator('summary').first().click()
    const source = panel.getByRole('link').first()

    const contrast = await source.evaluate(link => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')!
      const luminance = (color: string) => {
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 1, 1)
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
        const lin = (value: number) => {
          const v = value / 255
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!)
      }
      const fg = luminance(getComputedStyle(link).color)
      const bg = luminance(getComputedStyle(link.closest('li')!).backgroundColor)
      return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
    })
    expect(contrast).toBeGreaterThanOrEqual(4.5)
    await expect(panel.getByRole('link')).toHaveCount(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280)
    await panel.screenshot({
      path: info.outputPath('saved-source-evidence.png'),
      animations: 'disabled',
    })
  })
}

test('shows stale, missing and unavailable data honestly and keeps the synthetic flow independent', async ({
  page,
}) => {
  const old = '2020-06-01T00:00:00.000Z'
  await page.route('**/asmt10-sources.json', route =>
    route.fulfill({
      json: {
        version: 1,
        checkedAt: old,
        sources: {
          'reply-workflow': {
            status: 'matched',
            fetchedAt: old,
            excerpt: 'Old snapshot, test only.',
          },
          'cbic-web-copy': { status: 'unmatched', fetchedAt: old },
          'cbic-2019-copy': { status: 'unavailable' },
        },
      },
    })
  )
  await page.goto('/')
  await page.getByTestId('sample-asmt10-btn').click()
  const panel = page.getByTestId('official-source-check')
  await panel.locator('summary').first().click()
  await expect(panel.getByText(/Older Olostep snapshot/)).toBeVisible()
  await expect(panel.getByText(/No matching passage/)).toBeVisible()
  await expect(panel.getByText(/Fetch unavailable/)).toBeVisible()
  // Switching to another form swaps to that form's official source check.
  await page.getByRole('button', { name: /Fraud demand/ }).click()
  await expect(panel).toHaveCount(1)
  await expect(panel.getByText('Verify DRC-01 against official GST sources')).toBeVisible()
  await page.getByRole('button', { name: /Non-filer notice/ }).click()
  await expect(panel.getByText('Verify GSTR-3A against official GST sources')).toBeVisible()
  await page.getByRole('button', { name: /Pre-SCN intimation/ }).click()
  await expect(panel.getByText('Verify DRC-01A against official GST sources')).toBeVisible()
})

test('shows only one panel after ASMT-10 analysis and does not change its deadline', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByTestId('sample-asmt10-btn').click()
  await expect(page.getByTestId('official-source-check')).toHaveCount(1)
  await page.getByTestId('analyze-notice-btn').click()
  await page.getByTestId('privacy-confirm').click()
  const results = page.getByTestId('analysis-results')
  const deadline = results.getByTestId('deadline-badge-uncertain')
  await expect(deadline).toBeVisible()
  const panel = results.getByTestId('official-source-check')
  await panel.locator('summary').first().click()
  await expect(panel.getByText(/Saved references differ/)).toBeVisible()
  await expect(deadline).toHaveText('Check the deadline on your notice')
  await expect(page.getByTestId('official-source-check')).toHaveCount(1)
})
