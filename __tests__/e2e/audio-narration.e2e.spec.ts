import { test, expect } from '@playwright/test'
import path from 'path'

const ARTIFACT_DIR = process.env['AUDIO_SCREENSHOT_DIR'] || 'test-results/audio-screenshots'

// Minimal valid-looking MP3 frame bytes for browser mock tests
const MOCK_MP3_BYTES = Buffer.from([
  0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
])

test.describe('Explanation Audio Narration UI', () => {
  test('renders Listen to explanation, shows disclosure, controls, and handles language switch & errors', async ({
    page,
  }) => {
    let ttsRequests = 0
    await page.route('**/api/tts', async route => {
      ttsRequests += 1
      if (ttsRequests === 1) {
        await route.fulfill({
          status: 200,
          contentType: 'audio/mpeg',
          headers: {
            'Cache-Control': 'private, no-store, no-cache, must-revalidate',
            'X-TTS-Provider': 'elevenlabs',
          },
          body: MOCK_MP3_BYTES,
        })
      } else {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: 'Cloud speech service is not configured on this server.',
            code: 'TTS_UNAVAILABLE',
          }),
        })
      }
    })

    // Stub Audio so headless Chrome plays mock MP3 bytes deterministically without an audio device
    await page.addInitScript(() => {
      class MockBrowserAudio {
        playbackRate = 1
        preservesPitch = true
        currentTime = 0
        src = ''
        onended: (() => void) | null = null
        onerror: (() => void) | null = null
        constructor(url: string) {
          this.src = url
        }
        play() {
          return Promise.resolve()
        }
        pause() {}
      }
      ;(window as unknown as { Audio: typeof Audio }).Audio =
        MockBrowserAudio as unknown as typeof Audio
    })

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.getByTestId('sample-asmt10-btn').click()
    await page.getByTestId('analyze-notice-btn').click()
    await page.getByTestId('privacy-confirm').click()

    await expect(page.getByTestId('explanation-tabs')).toBeVisible({ timeout: 15000 })
    const listenBtn = page.getByTestId('listen-explanation-btn')
    await expect(listenBtn).toBeVisible()
    await expect(listenBtn).toContainText('Listen to explanation')

    // Click Listen -> privacy disclosure appears before any /api/tts call
    await listenBtn.click()
    expect(ttsRequests).toBe(0)
    await expect(page.getByTestId('audio-privacy-disclosure')).toBeVisible()
    await expect(page.getByTestId('audio-privacy-disclosure')).toContainText('ElevenLabs')

    // Confirm -> calls /api/tts and shows player controls
    await page.getByTestId('confirm-cloud-audio-btn').click()
    await expect(page.getByTestId('audio-player-controls')).toBeVisible()
    await expect(page.getByTestId('audio-play-pause-btn')).toBeVisible()
    await expect(page.getByTestId('audio-stop-btn')).toBeVisible()
    await expect(page.getByTestId('audio-speed-1')).toHaveAttribute('aria-pressed', 'true')
    expect(ttsRequests).toBe(1)

    // Change speed to 1.25x
    await page.getByTestId('audio-speed-1.25').click()
    await expect(page.getByTestId('audio-speed-1.25')).toHaveAttribute('aria-pressed', 'true')

    // Screenshot desktop light mode
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'audio-controls-1280-light.png'),
      fullPage: false,
    })

    // Switch language to Hindi -> stops playback and resets to Listen button
    await page.getByTestId('tab-hi').click()
    await expect(page.getByTestId('listen-explanation-btn')).toBeVisible()

    // Click Listen in Hindi -> second /api/tts returns 503 -> shows error state without blocking text
    await page.getByTestId('listen-explanation-btn').click()
    await expect(page.getByTestId('audio-error-state')).toBeVisible()
    await expect(page.getByTestId('explanation-content')).toBeVisible()

    // Mobile 390px dark mode check
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize({ width: 390, height: 844 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    )
    expect(overflow).toBe(false)
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, 'audio-controls-390-dark.png'),
      fullPage: false,
    })
  })

  test('plays native audio at the selected speed, completes, and stops on language change', async ({
    page,
  }) => {
    await page.route('**/api/tts', route =>
      route.fulfill({
        contentType: 'audio/wav',
        path: path.join(__dirname, '../fixtures/narration-tone.wav'),
      })
    )
    // Capture the detached native element without replacing its playback implementation.
    await page.addInitScript(() => {
      const play = HTMLAudioElement.prototype.play
      HTMLAudioElement.prototype.play = function () {
        Reflect.set(window, 'narrationAudio', this)
        return play.call(this)
      }
    })
    const playback = () =>
      page.evaluate(() => {
        const audio = Reflect.get(window, 'narrationAudio') as HTMLAudioElement | undefined
        return (
          audio && {
            currentTime: audio.currentTime,
            ended: audio.ended,
            paused: audio.paused,
            rate: audio.playbackRate,
            source: audio.getAttribute('src'),
          }
        )
      })

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.getByTestId('sample-asmt10-btn').click()
    await page.getByTestId('analyze-notice-btn').click()
    await page.getByTestId('privacy-confirm').click()
    await page.getByTestId('listen-explanation-btn').click()
    await page.getByTestId('confirm-cloud-audio-btn').click()
    await expect(page.getByRole('button', { name: 'Pause narration' })).toBeVisible()
    await page.getByTestId('audio-speed-1.25').click()
    await expect.poll(async () => (await playback())?.rate).toBe(1.25)
    await expect.poll(async () => (await playback())?.currentTime ?? 0).toBeGreaterThan(0)
    const replay = page.getByRole('button', { name: 'Replay narration' })
    await expect(replay).toBeVisible()
    expect(await playback()).toMatchObject({ ended: true })

    await replay.click()
    await expect.poll(async () => (await playback())?.paused).toBe(false)
    await page.getByTestId('tab-hi').click()
    await expect(page.getByTestId('listen-explanation-btn')).toBeVisible()
    expect(await playback()).toMatchObject({ paused: true, source: '' })
  })
})
