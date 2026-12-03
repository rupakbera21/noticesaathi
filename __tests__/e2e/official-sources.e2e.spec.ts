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
    await panel.locator('summary').click()
    await expect(panel.getByText('Public source check only.', { exact: false })).toBeVisible()
    await expect(panel.getByText(/references differ/)).toBeVisible()
    await expect(panel.getByRole('link')).toHaveCount(3)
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
  await panel.locator('summary').click()
  await expect(panel.getByText(/fetched versions differ/)).toBeVisible()
  await expect(panel.getByText('Test excerpt B')).toBeVisible()
  await expect(panel.getByText(/Fetched via Olostep/)).toHaveCount(2)
  await page.unroute('**/asmt10-sources.json')
  await page.route('**/asmt10-sources.json', route => route.fulfill({ status: 503 }))
  await page.reload()
  await page.getByTestId('sample-asmt10-btn').click()
  await panel.locator('summary').click()
  await expect(panel.getByText(/snapshot did not load/)).toBeVisible()
  await expect(panel.getByText(/Saved references differ/)).toBeVisible()
})
