import { test, expect } from '@playwright/test'

test.describe('Export Summary & Personal Details Review Flow', () => {
  test('analyzes notice, gates downloads behind personal details review, and downloads summary', async ({
    page,
  }) => {
    await page.goto('/')

    await page.getByTestId('sample-asmt10-btn').click()
    await page.getByTestId('analyze-notice-btn').click()
    await page.getByTestId('privacy-confirm').click()

    const exportBtn = page.getByTestId('open-export-modal-btn')
    await expect(exportBtn).toBeVisible({ timeout: 15000 })
    await exportBtn.click()

    const modal = page.getByTestId('export-summary-modal')
    await expect(modal).toBeVisible()

    // Download actions must stay disabled until personal details are confirmed
    await expect(page.getByTestId('download-md-btn')).toBeDisabled()
    await expect(page.getByTestId('download-txt-btn')).toBeDisabled()

    await page.getByTestId('review-trade-name-input').fill('M/s Reviewed Synthetic Traders')
    await page.getByTestId('export-draft-reply-textarea').fill('Edited reply before export')
    await page.getByTestId('confirm-personal-details-checkbox').check()

    await expect(page.getByTestId('download-md-btn')).toBeEnabled()

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('download-md-btn').click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^NoticeSaathi_Summary_.*\.md$/)
  })
})
