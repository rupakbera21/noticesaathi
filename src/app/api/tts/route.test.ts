/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { POST } from './route'
import { _setTtsProviderForTesting, TtsProvider, TtsServiceError } from '@/services/tts'

jest.mock('@/services/admission', () => {
  const actual = jest.requireActual('@/services/admission')
  return {
    ...actual,
    admit: jest.fn(async () => null),
  }
})

import { admit } from '@/services/admission'

const mockAdmit = admit as jest.MockedFunction<typeof admit>

describe('POST /api/tts', () => {
  afterEach(() => {
    _setTtsProviderForTesting(null)
    mockAdmit.mockReset().mockResolvedValue(null)
    jest.restoreAllMocks()
  })

  it('enforces rate limiting via admit()', async () => {
    const { NextResponse } = await import('next/server')
    mockAdmit.mockResolvedValueOnce(
      NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
    )

    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({ text: 'Hello', language: 'en' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(429)
    expect(mockAdmit).toHaveBeenCalledWith(req, 'tts')
  })

  it('rejects invalid language, empty text, oversized text, and extra provider options', async () => {
    const cases = [
      { text: '', language: 'en', speechProvider: 'elevenlabs' },
      { text: 'Hello', language: 'fr', speechProvider: 'elevenlabs' },
      { text: 'A'.repeat(8001), language: 'en', speechProvider: 'elevenlabs' },
      { text: 'Hello', language: 'en', speechProvider: 'elevenlabs', voiceId: 'custom-voice' },
      {
        text: 'Hello',
        language: 'en',
        speechProvider: 'elevenlabs',
        providerUrl: 'https://evil.example',
      },
    ]

    for (const payload of cases) {
      const req = new NextRequest('http://localhost:3000/api/tts', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
    }
  })

  it('rejects requests that omit speechProvider before provider selection or synthesis', async () => {
    const synthesize = jest.fn()
    _setTtsProviderForTesting({
      id: 'elevenlabs',
      name: 'ElevenLabs',
      isConfigured: () => true,
      getVoiceConfig: jest.fn(),
      synthesize,
    })

    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({ text: 'Notice explanation.', language: 'en' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(400)
    expect(mockAdmit).toHaveBeenCalledTimes(1)
    expect(synthesize).not.toHaveBeenCalled()
  })

  it('rejects text that exceeds the synthesis limit after speech normalization', async () => {
    const synthesize = jest.fn()
    _setTtsProviderForTesting({
      id: 'google-cloud-tts',
      name: 'Google Cloud Text-to-Speech',
      isConfigured: () => true,
      getVoiceConfig: jest.fn(),
      synthesize,
    })

    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({
        text: 'GST '.repeat(1400),
        language: 'en',
        speechProvider: 'google-cloud-tts',
      }),
    })
    const res = await POST(req)

    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ code: 'TTS_INVALID_INPUT' })
    expect(synthesize).not.toHaveBeenCalled()
    expect(mockAdmit).toHaveBeenCalledTimes(1)
  })

  it('rejects stale provider consent before quota admission or upstream synthesis', async () => {
    const synthesize = jest.fn()
    _setTtsProviderForTesting({
      id: 'google-cloud-tts',
      name: 'Google Cloud Text-to-Speech',
      isConfigured: () => true,
      getVoiceConfig: jest.fn(),
      synthesize,
    })
    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({ text: 'Sample.', language: 'en', speechProvider: 'elevenlabs' }),
    })
    const res = await POST(req)
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      code: 'TTS_PROVIDER_CHANGED',
      speechProvider: 'google-cloud-tts',
    })
    expect(mockAdmit).toHaveBeenCalledTimes(1)
    expect(synthesize).not.toHaveBeenCalled()
  })

  it('returns 503 TTS_UNAVAILABLE when provider is not configured', async () => {
    const unconfigured: TtsProvider = {
      id: 'google-cloud-tts',
      name: 'Google Cloud Text-to-Speech',
      isConfigured: () => false,
      getVoiceConfig: () => ({
        languageCode: 'en-IN',
        voiceName: 'en-IN-Neural2-A',
        displayLabel: 'English',
      }),
      synthesize: jest.fn(),
    }
    _setTtsProviderForTesting(unconfigured)

    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({
        text: 'Notice explanation.',
        language: 'en',
        speechProvider: 'google-cloud-tts',
      }),
    })
    const res = await POST(req)
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.code).toBe('TTS_UNAVAILABLE')
    expect(mockAdmit).toHaveBeenCalledTimes(1)
  })

  it('returns 503 TTS_UNAVAILABLE when TTS_PROVIDER is unsupported even if speechProvider differs', async () => {
    const prevProvider = process.env['TTS_PROVIDER']
    process.env['TTS_PROVIDER'] = 'azure'
    try {
      const req = new NextRequest('http://localhost:3000/api/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: 'Notice explanation.',
          language: 'en',
          speechProvider: 'elevenlabs',
        }),
      })
      const res = await POST(req)
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'TTS_UNAVAILABLE' })
    } finally {
      if (prevProvider === undefined) delete process.env['TTS_PROVIDER']
      else process.env['TTS_PROVIDER'] = prevProvider
    }
  })

  it('fails closed when the narration synthesis budget is unavailable', async () => {
    const synthesize = jest.fn()
    _setTtsProviderForTesting({
      id: 'google-cloud-tts',
      name: 'Google Cloud Text-to-Speech',
      isConfigured: () => true,
      getVoiceConfig: jest.fn(),
      synthesize,
    })
    const { NextResponse } = await import('next/server')
    mockAdmit
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(NextResponse.json({ error: 'Budget unavailable' }, { status: 429 }))

    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({ text: 'Hello', language: 'en', speechProvider: 'google-cloud-tts' }),
    })
    expect((await POST(req)).status).toBe(429)
    expect(mockAdmit).toHaveBeenNthCalledWith(2, req, 'tts-provider', 'tts')
    expect(synthesize).not.toHaveBeenCalled()
  })

  it('returns audio/mpeg with no-store headers and never logs sensitive narration text', async () => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {})
    const synthesizeSpy = jest.fn().mockResolvedValue({
      audioBuffer: Buffer.from('fake-mp3-audio'),
      mimeType: 'audio/mpeg',
      provider: 'google-cloud-tts',
      voiceName: 'en-IN-Neural2-A',
      languageCode: 'en-IN',
      charCount: 42,
      chunkCount: 1,
    })

    _setTtsProviderForTesting({
      id: 'google-cloud-tts',
      name: 'Google Cloud Text-to-Speech',
      isConfigured: () => true,
      getVoiceConfig: () => ({
        languageCode: 'en-IN',
        voiceName: 'en-IN-Neural2-A',
        displayLabel: 'English (India)',
      }),
      synthesize: synthesizeSpy,
    })

    const canaryPhrase = 'canary-narration-phrase'
    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({
        text: `Notice for [GSTIN_1] demand ₹50,000 ${canaryPhrase}`,
        language: 'en',
        speechProvider: 'google-cloud-tts',
      }),
    })

    const res = await POST(req)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('audio/mpeg')
    expect(res.headers.get('Cache-Control')).toContain('no-store')
    expect(res.headers.get('Cache-Control')).toContain('private')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('X-TTS-Provider')).toBe('google-cloud-tts')

    const loggedText = JSON.stringify(infoSpy.mock.calls)
    expect(loggedText).not.toContain(canaryPhrase)
    expect(loggedText).not.toContain('GSTIN')
  })

  it('propagates TtsServiceError status safely', async () => {
    _setTtsProviderForTesting({
      id: 'google-cloud-tts',
      name: 'Google Cloud Text-to-Speech',
      isConfigured: () => true,
      getVoiceConfig: () => ({
        languageCode: 'hi-IN',
        voiceName: 'hi-IN-Neural2-A',
        displayLabel: 'Hindi',
      }),
      synthesize: jest.fn().mockRejectedValue(new TtsServiceError(504, 'TTS_TIMEOUT', 'Timed out')),
    })
    jest.spyOn(console, 'warn').mockImplementation(() => {})

    const req = new NextRequest('http://localhost:3000/api/tts', {
      method: 'POST',
      body: JSON.stringify({
        text: 'यह नोटिस है।',
        language: 'hi',
        speechProvider: 'google-cloud-tts',
      }),
    })
    const res = await POST(req)
    expect(res.status).toBe(504)
  })
})
