import React from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { axe, toHaveNoViolations } from 'jest-axe'
import { ExplanationAudioPlayer } from '@/components/ExplanationAudioPlayer'

expect.extend(toHaveNoViolations)

class MockAudio {
  public playbackRate = 1
  public preservesPitch = false
  public currentTime = 0
  public src: string
  public onended: (() => void) | null = null
  public onerror: (() => void) | null = null
  public play = jest.fn().mockResolvedValue(undefined)
  public pause = jest.fn()

  constructor(url: string) {
    this.src = url
    MockAudio.instances.push(this)
  }

  static instances: MockAudio[] = []
}

describe('ExplanationAudioPlayer', () => {
  const originalFetch = global.fetch
  const originalAudio = global.Audio
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  const originalSpeechSynthesis = window.speechSynthesis
  const originalUtterance = global.SpeechSynthesisUtterance

  beforeEach(() => {
    MockAudio.instances = []
    ;(global as unknown as { Audio: typeof Audio }).Audio = MockAudio as unknown as typeof Audio
    let urlSeq = 0
    URL.createObjectURL = jest.fn(() => `blob:mock-audio-${++urlSeq}`)
    URL.revokeObjectURL = jest.fn()
  })

  afterEach(() => {
    global.fetch = originalFetch
    global.Audio = originalAudio
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: originalSpeechSynthesis,
    })
    global.SpeechSynthesisUtterance = originalUtterance
    jest.restoreAllMocks()
  })

  it('names Google and sends its identifier only after confirming', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['mp3']) })
    global.fetch = fetchMock
    render(
      <ExplanationAudioPlayer
        speechProvider="google-cloud-tts"
        explanation="Sample."
        language="en"
      />
    )
    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    expect(screen.getByTestId('audio-privacy-disclosure')).toHaveTextContent(
      'Google Cloud Text-to-Speech'
    )
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))
    await screen.findByRole('button', { name: 'Pause narration' })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tts',
      expect.objectContaining({
        body: JSON.stringify({
          text: 'Sample.',
          language: 'en',
          speechProvider: 'google-cloud-tts',
        }),
      })
    )
  })

  it('shows privacy disclosure before first cloud request, then plays, pauses, resumes, changes speed, stops, and replays from cache', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['fake-mp3'], { type: 'audio/mpeg' }),
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const { container } = render(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="This ASMT-10 notice states a demand of ₹50,000 for [GSTIN_1]."
        language="en"
      />
    )

    const listenBtn = screen.getByTestId('listen-explanation-btn')
    expect(listenBtn).toHaveTextContent('Listen to explanation')

    // Accessibility check in idle state
    expect(await axe(container)).toHaveNoViolations()

    // Click Listen -> shows privacy disclosure BEFORE any network call
    fireEvent.click(listenBtn)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByTestId('audio-privacy-disclosure')).toHaveTextContent(
      'receives the displayed explanation after it is formatted for speech'
    )
    expect(screen.getByTestId('audio-privacy-disclosure')).toHaveTextContent('ElevenLabs')

    // Confirm cloud audio
    fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))

    await waitFor(() => {
      expect(screen.getByTestId('audio-play-pause-btn')).toHaveTextContent('Pause')
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(MockAudio.instances).toHaveLength(1)
    const audio = MockAudio.instances[0]!
    expect(audio.preservesPitch).toBe(true)

    // Speed change does NOT re-fetch
    fireEvent.click(screen.getByTestId('audio-speed-1.25'))
    expect(audio.playbackRate).toBe(1.25)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Pause and Resume
    fireEvent.click(screen.getByTestId('audio-play-pause-btn'))
    expect(audio.pause).toHaveBeenCalled()
    expect(screen.getByTestId('audio-play-pause-btn')).toHaveTextContent('Resume')

    fireEvent.click(screen.getByTestId('audio-play-pause-btn'))
    expect(audio.play).toHaveBeenCalledTimes(2)
    await waitFor(() => {
      expect(screen.getByTestId('audio-play-pause-btn')).toHaveTextContent('Pause')
    })

    // Stop resets to idle, and clicking Listen again replays from cache without another fetch
    fireEvent.click(screen.getByTestId('audio-stop-btn'))
    expect(screen.getByTestId('listen-explanation-btn')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    await waitFor(() => {
      expect(screen.getByTestId('audio-play-pause-btn')).toHaveTextContent('Pause')
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each(['Resume', 'Replay'])('shows recovery when %s cannot play cloud audio', async action => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['fake-mp3'], { type: 'audio/mpeg' }),
    })

    render(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="English explanation"
        language="en"
      />
    )
    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))
    const playPause = await screen.findByRole('button', { name: 'Pause narration' })
    const audio = MockAudio.instances[0]!
    if (action === 'Resume') fireEvent.click(playPause)
    else act(() => audio.onended?.())
    audio.play.mockRejectedValueOnce(new DOMException('Playback blocked', 'NotAllowedError'))

    fireEvent.click(screen.getByRole('button', { name: `${action} narration` }))
    expect(await screen.findByTestId('audio-error-state')).toHaveTextContent('Click Retry to play.')
  })

  it('retries browser voice without cloud consent and starts fresh after pause and stop', () => {
    global.fetch = jest.fn()
    const speech = {
      paused: false,
      getVoices: () => [{ lang: 'en-IN', name: 'Rishi' }],
      cancel: jest.fn(),
      pause: jest.fn((): void => {
        speech.paused = true
      }),
      resume: jest.fn((): void => {
        speech.paused = false
      }),
      speak: jest.fn<void, [{ onerror: () => void }]>(),
    }
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: speech })
    global.SpeechSynthesisUtterance = jest.fn().mockImplementation((text: string) => ({
      text,
    })) as unknown as typeof SpeechSynthesisUtterance

    render(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="English explanation"
        language="en"
      />
    )
    const startBrowser = () => {
      fireEvent.click(screen.getByTestId('listen-explanation-btn'))
      fireEvent.click(screen.getByTestId('use-browser-voice-btn'))
    }
    startBrowser()
    fireEvent.click(screen.getByRole('button', { name: 'Pause narration' }))
    fireEvent.click(screen.getByTestId('audio-stop-btn'))
    startBrowser()

    expect(speech.speak).toHaveBeenCalledTimes(2)
    expect(speech.resume).toHaveBeenCalledTimes(1)
    expect(speech.resume.mock.invocationCallOrder[0]).toBeLessThan(
      speech.speak.mock.invocationCallOrder[1]!
    )

    act(() => speech.speak.mock.calls[1]![0].onerror())
    fireEvent.click(screen.getByTestId('audio-retry-btn'))
    expect(speech.speak).toHaveBeenCalledTimes(3)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('stops playback and ignores stale responses when language switches or component unmounts', async () => {
    let resolveFetch!: (val: unknown) => void
    const pendingFetch = new Promise(resolve => {
      resolveFetch = resolve
    })
    global.fetch = jest.fn(() => pendingFetch) as unknown as typeof fetch

    const { rerender, unmount } = render(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="English explanation"
        language="en"
      />
    )

    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))
    expect(screen.getByTestId('audio-loading-state')).toBeInTheDocument()

    // Switch language while request is in flight -> cancels & returns to idle
    rerender(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="Hindi explanation"
        language="hi"
      />
    )
    expect(screen.getByTestId('listen-explanation-btn')).toBeInTheDocument()

    // Resolve stale fetch -> must NOT start playing
    await act(async () => {
      resolveFetch({
        ok: true,
        blob: async () => new Blob(['stale'], { type: 'audio/mpeg' }),
      })
    })
    expect(MockAudio.instances).toHaveLength(0)

    unmount()
  })

  it('shows error state and only uses browser speech when matching language voice exists', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
    }) as unknown as typeof fetch

    const speakMock = jest.fn()
    const cancelMock = jest.fn()
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [{ lang: 'en-IN', name: 'Rishi' }],
        speak: speakMock,
        cancel: cancelMock,
        pause: jest.fn(),
        resume: jest.fn(),
      },
    })
    global.SpeechSynthesisUtterance = jest.fn().mockImplementation((text: string) => ({
      text,
      lang: '',
      rate: 1,
      voice: null,
      onend: null,
      onerror: null,
    })) as unknown as typeof SpeechSynthesisUtterance

    // For Hindi, only an English voice exists -> must NOT offer browser voice fallback
    const { rerender } = render(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="यह हिंदी व्याख्या है।"
        language="hi"
      />
    )
    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    expect(screen.queryByTestId('use-browser-voice-btn')).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))

    await waitFor(() => {
      expect(screen.getByTestId('audio-error-state')).toHaveTextContent(
        'Cloud speech service is not configured on this server. You can read the explanation or use a browser voice.'
      )
    })
    expect(screen.queryByTestId('audio-fallback-btn')).not.toBeInTheDocument()

    // For English, en-IN voice exists -> offers browser voice fallback
    rerender(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="This is an English explanation."
        language="en"
      />
    )
    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    await waitFor(() => {
      expect(screen.getByTestId('audio-fallback-btn')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('audio-fallback-btn'))
    expect(speakMock).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('browser-voice-disclosure')).toBeInTheDocument()
  })

  it('reacts to asynchronously loaded voices via voiceschanged and cleans up the listener', async () => {
    let voices: Array<{ lang: string; name: string }> = []
    const listeners = new Map<string, Set<() => void>>()
    const addEventListener = jest.fn((event: string, cb: () => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event)!.add(cb)
    })
    const removeEventListener = jest.fn((event: string, cb: () => void) => {
      listeners.get(event)?.delete(cb)
    })

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => voices,
        addEventListener,
        removeEventListener,
        speak: jest.fn(),
        cancel: jest.fn(),
        pause: jest.fn(),
        resume: jest.fn(),
      },
    })

    const { unmount } = render(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="Notice explanation."
        language="bn"
      />
    )
    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    expect(screen.queryByTestId('use-browser-voice-btn')).not.toBeInTheDocument()

    voices = [{ lang: 'bn-IN', name: 'Tanishaa' }]
    act(() => {
      listeners.get('voiceschanged')?.forEach(cb => cb())
    })

    await waitFor(() => {
      expect(screen.getByTestId('use-browser-voice-btn')).toBeInTheDocument()
    })

    unmount()
    expect(removeEventListener).toHaveBeenCalledWith('voiceschanged', expect.any(Function))
  })

  it.each([
    [
      'rollback 400 schema rejection',
      400,
      {
        error: 'Invalid narration request',
        issues: [{ code: 'unrecognized_keys', keys: ['speechProvider'] }],
      },
      'Reload the page to continue',
    ],
    [
      '409 provider mismatch',
      409,
      {
        error: 'Speech provider changed. Reload to review the current provider.',
        code: 'TTS_PROVIDER_CHANGED',
      },
      'Reload the page to review the new provider before playing audio',
    ],
  ])(
    'offers a reload recovery path instead of Retry on %s',
    async (_label, status, body, expectedText) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status,
        json: async () => body,
      })

      render(
        <ExplanationAudioPlayer
          speechProvider="elevenlabs"
          explanation="Notice explanation."
          language="en"
        />
      )

      fireEvent.click(screen.getByTestId('listen-explanation-btn'))
      fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))

      const errorBanner = await screen.findByTestId('audio-error-state')
      expect(errorBanner).toHaveTextContent(expectedText)
      expect(screen.getByTestId('audio-reload-btn')).toBeInTheDocument()
      expect(screen.queryByTestId('audio-retry-btn')).not.toBeInTheDocument()
    }
  )

  it('refreshes consent in place without reloading or carrying consent over when 409 includes speechProvider', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
          error: 'Speech provider changed. Review the current provider before playing audio.',
          code: 'TTS_PROVIDER_CHANGED',
          speechProvider: 'google-cloud-tts',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        blob: async () => new Blob(['fake-mp3'], { type: 'audio/mpeg' }),
      })
    global.fetch = fetchMock

    render(
      <ExplanationAudioPlayer
        speechProvider="elevenlabs"
        explanation="Notice explanation."
        language="en"
      />
    )

    fireEvent.click(screen.getByTestId('listen-explanation-btn'))
    expect(screen.getByTestId('audio-privacy-disclosure')).toHaveTextContent('ElevenLabs')
    fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))

    // Switched in-place to Google Cloud TTS consent card without carrying consent over
    const updatedDisclosure = await screen.findByTestId('audio-privacy-disclosure')
    expect(updatedDisclosure).toHaveTextContent('Google Cloud Text-to-Speech')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByTestId('confirm-cloud-audio-btn'))
    await waitFor(() => {
      expect(screen.getByTestId('audio-play-pause-btn')).toBeInTheDocument()
    })
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      speechProvider: 'google-cloud-tts',
    })
  })
})
