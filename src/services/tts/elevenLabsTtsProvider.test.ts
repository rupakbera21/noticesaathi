import { ElevenLabsTtsProvider, TtsServiceError, getTtsProvider } from './index'

describe('ElevenLabsTtsProvider', () => {
  const originalFetch = global.fetch
  const originalEnv = { ...process.env }

  afterEach(() => {
    global.fetch = originalFetch
    process.env = { ...originalEnv }
    jest.restoreAllMocks()
  })

  it('reports unconfigured when ELEVENLABS_API_KEY is missing or placeholder', () => {
    expect(new ElevenLabsTtsProvider({ apiKey: '' }).isConfigured()).toBe(false)
    expect(new ElevenLabsTtsProvider({ apiKey: 'your_key_here' }).isConfigured()).toBe(false)
    expect(new ElevenLabsTtsProvider({ apiKey: 'valid-secret-key' }).isConfigured()).toBe(true)
  })

  it('selects ElevenLabs by default without requiring Google TTS credentials', () => {
    delete process.env['TTS_PROVIDER']
    delete process.env['GOOGLE_CLOUD_TTS_API_KEY']
    process.env['ELEVENLABS_API_KEY'] = 'el-test-key'

    const provider = getTtsProvider()
    expect(provider.id).toBe('elevenlabs')
    expect(provider.isConfigured()).toBe(true)
  })

  it('calls official ElevenLabs Create Speech API with xi-api-key, eleven_v3, and mp3_44100_128', async () => {
    const mockBytes = Uint8Array.from([0xff, 0xfb, 0x90, 0x64])
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => mockBytes.buffer,
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const provider = new ElevenLabsTtsProvider({
      apiKey: 'el-test-key',
      modelId: 'eleven_v3',
      voiceIds: {
        en: 'ehkmHwveHNn5eiLBcJT9',
        hi: 'CFsvjsiSRcQFtKgzWpMh',
        bn: 'tjjrXn7E3t87z2yjvund',
      },
    })

    const result = await provider.synthesize({ text: 'यह एक परीक्षण है।', language: 'hi' })
    expect(result.mimeType).toBe('audio/mpeg')
    expect(result.provider).toBe('elevenlabs')
    expect(result.voiceName).toBe('CFsvjsiSRcQFtKgzWpMh')
    expect(result.languageCode).toBe('hi-IN')
    expect(result.audioBuffer.byteLength).toBe(4)

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.elevenlabs.io/v1/text-to-speech/CFsvjsiSRcQFtKgzWpMh?output_format=mp3_44100_128',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'xi-api-key': 'el-test-key',
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        }),
        body: JSON.stringify({
          text: 'यह एक परीक्षण है।',
          model_id: 'eleven_v3',
          language_code: 'hi',
        }),
      })
    )
  })

  it.each(['en', 'hi', 'bn'] as const)(
    'sends the bare %s code for v3 and omits it in v2',
    async language => {
      const fetchMock = jest
        .fn()
        .mockResolvedValue({ ok: true, arrayBuffer: async () => new Uint8Array([1]).buffer })
      global.fetch = fetchMock
      for (const modelId of ['eleven_v3', 'eleven_multilingual_v2']) {
        const provider = new ElevenLabsTtsProvider({ apiKey: 'el-test-key', modelId })
        await provider.synthesize({ text: 'Sample.', language })
        const request = JSON.parse(fetchMock.mock.calls.at(-1)?.[1].body)
        if (modelId === 'eleven_v3') expect(request.language_code).toBe(language)
        else expect(request).not.toHaveProperty('language_code')
      }
    }
  )

  it('preserves Google-only deployments unless ElevenLabs is explicitly selected', () => {
    delete process.env['TTS_PROVIDER']
    delete process.env['ELEVENLABS_API_KEY']
    process.env['GOOGLE_CLOUD_TTS_API_KEY'] = 'test-google'
    expect(getTtsProvider().id).toBe('google-cloud-tts')

    // Adding ElevenLabs credentials while TTS_PROVIDER is unset must not switch active traffic away from Google
    process.env['ELEVENLABS_API_KEY'] = 'el-test-key'
    expect(getTtsProvider().id).toBe('google-cloud-tts')

    process.env['TTS_PROVIDER'] = 'elevenlabs'
    expect(getTtsProvider().id).toBe('elevenlabs')
    process.env['TTS_PROVIDER'] = 'google'
    expect(getTtsProvider().id).toBe('google-cloud-tts')
  })

  it('disables cloud TTS safely when TTS_PROVIDER is an unsupported value', async () => {
    process.env['TTS_PROVIDER'] = 'unsupported-provider'
    process.env['ELEVENLABS_API_KEY'] = 'el-test-key'
    process.env['GOOGLE_CLOUD_TTS_API_KEY'] = 'test-google'

    const provider = getTtsProvider()
    expect(provider.id).toBe('unconfigured')
    expect(provider.isConfigured()).toBe(false)
    await expect(provider.synthesize({ text: 'Sample.', language: 'en' })).rejects.toMatchObject({
      status: 503,
      code: 'TTS_UNAVAILABLE',
    })
  })

  it('maps 401, 403/404 voice access, quota_exceeded, and 429 to distinct safe errors', async () => {
    const provider = new ElevenLabsTtsProvider({ apiKey: 'el-test-key' })

    const cases: Array<[number, unknown, string]> = [
      [401, { detail: { status: 'invalid_api_key' } }, 'TTS_AUTH_ERROR'],
      [403, { detail: { status: 'voice_not_found' } }, 'TTS_VOICE_UNAVAILABLE'],
      [401, { detail: { status: 'quota_exceeded' } }, 'TTS_QUOTA_EXCEEDED'],
      [429, { detail: { status: 'too_many_concurrent_requests' } }, 'TTS_RATE_LIMITED'],
    ]

    for (const [status, body, expectedCode] of cases) {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status,
        json: async () => body,
      }) as unknown as typeof fetch

      await expect(provider.synthesize({ text: 'Hello', language: 'en' })).rejects.toMatchObject({
        code: expectedCode,
      })
    }
  })

  it('throws TTS_UNAVAILABLE when not configured', async () => {
    const provider = new ElevenLabsTtsProvider({ apiKey: '' })
    await expect(provider.synthesize({ text: 'Hello', language: 'en' })).rejects.toBeInstanceOf(
      TtsServiceError
    )
  })
})
