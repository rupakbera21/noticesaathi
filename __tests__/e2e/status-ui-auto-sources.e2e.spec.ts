import { expect, test } from '@playwright/test'
import path from 'path'

const SCREENSHOT_DIR = path.join(
  'C:',
  'Users',
  'RUPAK',
  '.gemini',
  'antigravity',
  'brain',
  '07571d58-3f6c-4b92-91cd-48100bb2e5cb',
  'screenshots'
)

test.describe('Result Status UI & Automatic Source Verification', () => {
  test('cleans up status alerts, auto-verifies GSTR-3A Section 62 & Rule 68, and renders cleanly', async ({
    page,
  }) => {
    let verifyCalls = 0
    await page.route('**/api/sources/verify', async route => {
      verifyCalls += 1
      const body = route.request().postDataJSON() as { analysisId: string }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          analysisId: body.analysisId,
          overallStatus: 'supporting_passage_found',
          checkedAt: '2026-12-05T04:00:00Z',
          privateFactsNote:
            'Checks statutory identifiers only. Payments, filings, receipt dates, and notice amounts require your own records.',
          claims: [],
          references: [
            {
              identifier: 'Section 46',
              citedInNotice: true,
              matchType: 'exact',
              status: 'supporting_passage_found',
              officialTitle: 'CGST Act, 2017 — Section 46 (Notice to return defaulters)',
              officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
              authority: 'CBIC / Govt of India',
              excerpt: '46. Notice to return defaulters. — Fifteen days to furnish pending return.',
              fetchedAt: '2026-12-05T04:00:00Z',
              cached: false,
              sourceType: 'live_olostep',
              scope: 'Official provision passage retrieved.',
            },
            {
              identifier: 'Section 62',
              citedInNotice: true,
              matchType: 'exact',
              status: 'supporting_passage_found',
              officialTitle: 'CGST Act, 2017 — Section 62 (Assessment of non-filers of returns)',
              officialUrl: 'https://cbic-gst.gov.in/pdf/CGST-Act-Updated-30092020.pdf',
              authority: 'CBIC / Govt of India',
              excerpt:
                '62. Assessment of non-filers of returns. — Best-judgment assessment within 5 years; deemed withdrawn if valid return furnished.',
              fetchedAt: '2026-12-05T04:00:00Z',
              cached: true,
              sourceType: 'cached_olostep',
              scope: 'Official provision passage retrieved.',
              amendmentNote:
                'Finance Act, 2023 extended withdrawal window from 30 days to 60/120 days.',
            },
            {
              identifier: 'Rule 68',
              citedInNotice: true,
              matchType: 'exact',
              status: 'supporting_passage_found',
              officialTitle: 'CGST Rules, 2017 — Rule 68 (Notice to non-filers of returns)',
              officialUrl: 'https://cbic-gst.gov.in/pdf/cgst-rules-01july2017.pdf',
              authority: 'CBIC / Govt of India',
              excerpt: '68. Notice to non-filers of returns in FORM GSTR-3A electronically.',
              fetchedAt: '2026-12-05T04:00:00Z',
              cached: false,
              sourceType: 'live_olostep',
              scope: 'Official provision passage retrieved.',
            },
          ],
        }),
      })
    })

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await page.getByTestId('sample-gstr3a-btn').click()
    await page.getByTestId('analyze-notice-btn').click()
    await page.getByTestId('privacy-confirm').click()

    const results = page.getByTestId('analysis-results')
    await expect(results).toBeVisible({ timeout: 15000 })

    // Old raw paragraphs are gone
    await expect(results.getByText(/Unverified reference:/)).toHaveCount(0)
    await expect(results.getByText(/Processing: GROQ\./)).toHaveCount(0)

    // Analysis details starts collapsed
    const details = results.getByTestId('analysis-details')
    await expect(details).toBeVisible()
    await expect(details).not.toHaveAttribute('open', '')

    // Official sources auto-checked without user click
    const officialPanel = results.getByTestId('official-source-check')
    await expect(
      officialPanel.getByTestId('source-status-supporting_passage_found').first()
    ).toBeVisible()
    expect(verifyCalls).toBe(1)

    // Open official sources panel, expand Section 62 details, & capture desktop screenshot
    await officialPanel.locator('summary').first().click()
    await expect(officialPanel.getByTestId('checked-references-list')).toBeVisible()
    await officialPanel
      .getByTestId('checked-references-list')
      .locator('summary')
      .filter({ hasText: 'Section 62' })
      .click()
    await officialPanel.screenshot({
      path: path.join(SCREENSHOT_DIR, 'status-ui-after-official-sources.png'),
      animations: 'disabled',
    })
    await results.screenshot({
      path: path.join(SCREENSHOT_DIR, 'status-ui-after-desktop.png'),
      animations: 'disabled',
    })

    // Switching language to Hindi must NOT trigger another /api/sources/verify call
    await page.getByTestId('tab-hi').click()
    expect(verifyCalls).toBe(1)

    // Responsive 360px check
    await page.setViewportSize({ width: 360, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  })
})
