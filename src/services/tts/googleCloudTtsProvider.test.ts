import { GoogleCloudTtsProvider } from './googleCloudTtsProvider'
import { TtsServiceError } from './types'

describe('GoogleCloudTtsProvider', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
    jest.restoreAllMocks()
  })

  it('reports unconfigured when API key is missing', async () => {
    const provider = new GoogleCloudTtsProvider('')
    expect(provider.isConfigured()).toBe(false)
    await expect(provider.synthesize({ text: 'Hello', language: 'en' })).rejects.toMatchObject({
      status: 503,
      code: 'TTS_UNAVAILABLE',
    })
  })

  it('synthesizes audio using the expected voice allowlist and headers', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ audioContent: Buffer.from('mp3-bytes').toString('base64') }),
    })
    global.fetch = mockFetch as unknown as typeof fetch

    const provider = new GoogleCloudTtsProvider('test-key')
    const res = await provider.synthesize({ text: 'नमस्ते व्यापारी', language: 'hi' })

    expect(res.mimeType).toBe('audio/mpeg')
    expect(res.voiceName).toBe('hi-IN-Neural2-A')
    expect(res.languageCode).toBe('hi-IN')
    expect(res.audioBuffer.toString()).toBe('mp3-bytes')
    expect(mockFetch).toHaveBeenCalledWith(
      'https://texttospeech.googleapis.com/v1/text:synthesize',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-goog-api-key': 'test-key' }),
      })
    )
  })

  it('handles provider 429 rate limit and empty audio errors', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 429 }) as unknown as typeof fetch
    const provider = new GoogleCloudTtsProvider('test-key')
    await expect(provider.synthesize({ text: 'Test', language: 'bn' })).rejects.toBeInstanceOf(
      TtsServiceError
    )

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ audioContent: '' }),
    }) as unknown as typeof fetch
    await expect(provider.synthesize({ text: 'Test', language: 'en' })).rejects.toMatchObject({
      code: 'TTS_EMPTY_AUDIO',
    })
  })

  it('aborts cleanly when signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const provider = new GoogleCloudTtsProvider('test-key')
    await expect(
      provider.synthesize({ text: 'Test', language: 'en', signal: controller.signal })
    ).rejects.toMatchObject({ code: 'TTS_ABORTED' })
  })
})
