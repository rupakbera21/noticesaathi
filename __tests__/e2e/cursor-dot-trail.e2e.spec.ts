import { test, expect } from '@playwright/test'
import path from 'path'

const SCREENSHOT_DIR =
  process.env['CURSOR_SCREENSHOT_DIR'] ||
  path.join(
    'C:',
    'Users',
    'RUPAK',
    '.gemini',
    'antigravity',
    'brain',
    '07571d58-3f6c-4b92-91cd-48100bb2e5cb',
    'screenshots'
  )

test.describe('CursorDotTrail E2E Verification', () => {
  test('renders dot trail, hover ring, preserves native text/input cursors, and navigates / <-> /trust cleanly', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    page.on('pageerror', err => consoleErrors.push(err.message))

    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')

    // Before first pointer move: canvas exists, no phantom cursor active
    const canvases = page.locator('[data-testid="cursor-dot-trail"]')
    await expect(canvases).toHaveCount(1)
    await expect(canvases).toHaveAttribute('aria-hidden', 'true')
    const activeBeforeMove = await page.evaluate(() =>
      document.documentElement.classList.contains('custom-cursor-active')
    )
    expect(activeBeforeMove).toBe(false)

    // Sweep mouse across viewport to generate moving trail in light mode
    await page.mouse.move(120, 140)
    await page.mouse.move(220, 190, { steps: 6 })
    await page.mouse.move(360, 250, { steps: 6 })
    await page.waitForTimeout(30)

    const activeAfterMove = await page.evaluate(() =>
      document.documentElement.classList.contains('custom-cursor-active')
    )
    expect(activeAfterMove).toBe(true)

    const hasPixels = await page.evaluate(() => {
      const c = document.querySelector(
        '[data-testid="cursor-dot-trail"]'
      ) as HTMLCanvasElement | null
      if (!c) return false
      const ctx = c.getContext('2d')
      if (!ctx) return false
      const data = ctx.getImageData(0, 0, c.width, c.height).data
      for (let i = 3; i < data.length; i += 4) {
        if ((data[i] ?? 0) > 0) return true
      }
      return false
    })
    expect(hasPixels).toBe(true)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'cursor-dot-trail-light.png') })

    // Hover a button in dark mode to capture expanded hover ring
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    const sampleBtn = page.getByTestId('sample-asmt10-btn')
    const btnBox = await sampleBtn.boundingBox()
    expect(btnBox).not.toBeNull()
    await page.mouse.move(btnBox!.x + btnBox!.width / 2, btnBox!.y + btnBox!.height / 2, {
      steps: 8,
    })
    await page.waitForTimeout(120)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'cursor-dot-trail-hover-dark.png') })

    // Click still works (not blocked)
    await sampleBtn.click()

    // Over textarea, custom cursor yields so native I-beam cursor is preserved
    const textarea = page.locator('textarea').first()
    const taBox = await textarea.boundingBox()
    expect(taBox).not.toBeNull()
    await page.mouse.move(taBox!.x + 30, taBox!.y + 20)
    await page.waitForTimeout(30)
    const activeOverTextarea = await page.evaluate(() =>
      document.documentElement.classList.contains('custom-cursor-active')
    )
    expect(activeOverTextarea).toBe(false)

    // Pointer exit deactivates custom cursor
    await page.mouse.move(50, 50)
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.classList.contains('custom-cursor-active'))
      )
      .toBe(true)
    await page.evaluate(() => document.dispatchEvent(new MouseEvent('mouseleave')))
    const activeAfterLeave = await page.evaluate(() =>
      document.documentElement.classList.contains('custom-cursor-active')
    )
    expect(activeAfterLeave).toBe(false)

    // Resize viewport cleanly
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.mouse.move(200, 200)
    const overflowHome = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(overflowHome).toBe(false)

    // Navigate to /trust and verify single canvas and trail
    await page.goto('/trust')
    await expect(page.locator('[data-testid="cursor-dot-trail"]')).toHaveCount(1)
    await page.mouse.move(260, 220, { steps: 6 })
    await page.waitForTimeout(40)
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'cursor-dot-trail-trust.png') })
    const overflowTrust = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(overflowTrust).toBe(false)

    expect(consoleErrors).toEqual([])
  })

  test('stays inactive under prefers-reduced-motion: reduce', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.mouse.move(200, 200, { steps: 4 })
    const active = await page.evaluate(() =>
      document.documentElement.classList.contains('custom-cursor-active')
    )
    expect(active).toBe(false)
  })
})
