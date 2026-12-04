'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React from 'react'
import { NarrationLanguage, normalizeSpeechText } from '@/services/tts/normalizeSpeechText'
import {
  applyAudioPitchPreservation,
  findMatchingBrowserVoice,
  LANGUAGE_META,
  PlaybackSpeed,
} from './audioPlayerUtils'

export type PlayerStatus = 'idle' | 'consent' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
export type ActiveMode = 'cloud' | 'browser' | null

export interface AudioStateCallbacks {
  setStatus: (s: PlayerStatus) => void
  setActiveMode: (m: ActiveMode) => void
  setErrorMessage: (m: string | null) => void
  setRequiresReload: (r: boolean) => void
  setLiveAnnouncement: (m: string) => void
  failWith: (m: string, requiresReload?: boolean) => void
}

type TtsFetchResult =
  | { ok: true; blob: Blob }
  | {
      ok: false
      errorMessage: string
      requiresReload?: boolean
      updatedSpeechProvider?: SpeechProvider
    }

const TTS_CODE_MESSAGES = {
  TTS_UNAVAILABLE:
    'Cloud speech service is not configured on this server. You can read the explanation or use a browser voice.',
  TTS_AUTH_ERROR:
    'Cloud speech authentication failed on the server. You can still read the explanation.',
  TTS_VOICE_UNAVAILABLE:
    'Configured cloud voice is unavailable on this speech plan. You can still read the explanation.',
  TTS_QUOTA_EXCEEDED:
    'Cloud speech credits are exhausted right now. You can still read the explanation or use a browser voice.',
  TTS_RATE_LIMITED: 'Speech service rate limit reached. Please wait a moment and retry.',
  TTS_TIMEOUT: 'Audio generation timed out. Please try again.',
  TTS_EMPTY_AUDIO: 'Speech provider returned empty audio. Please retry.',
  TTS_PROVIDER_CHANGED:
    'The speech provider changed. Reload the page to review the new provider before playing audio.',
  TTS_INVALID_INPUT: 'This explanation could not be prepared for speech.',
} as const

function mapHttpError(
  status: number,
  code?: string
): { errorMessage: string; requiresReload: boolean } {
  if (code === 'TTS_PROVIDER_CHANGED') {
    return { errorMessage: TTS_CODE_MESSAGES.TTS_PROVIDER_CHANGED, requiresReload: true }
  }
  const known = code ? (TTS_CODE_MESSAGES as Record<string, string | undefined>)[code] : undefined
  if (known) return { errorMessage: known, requiresReload: false }
  if (status === 400) {
    return {
      errorMessage:
        'The speech service version changed. Reload the page to continue (this clears the current notice), or use a browser voice.',
      requiresReload: true,
    }
  }
  if (status === 429)
    return { errorMessage: TTS_CODE_MESSAGES.TTS_RATE_LIMITED, requiresReload: false }
  if (status === 503)
    return { errorMessage: TTS_CODE_MESSAGES.TTS_UNAVAILABLE, requiresReload: false }
  if (status === 504) return { errorMessage: TTS_CODE_MESSAGES.TTS_TIMEOUT, requiresReload: false }
  return {
    errorMessage: 'Audio isn’t available right now. You can still read the explanation.',
    requiresReload: false,
  }
}

async function parseHttpErrorResponse(
  res: Response
): Promise<Extract<TtsFetchResult, { ok: false }>> {
  let code: string | undefined
  let updatedSpeechProvider: SpeechProvider | undefined
  try {
    const json = (await res.json()) as { code?: string; speechProvider?: string }
    code = json?.code
    if (json?.speechProvider === 'elevenlabs' || json?.speechProvider === 'google-cloud-tts') {
      updatedSpeechProvider = json.speechProvider
    }
  } catch {
    // Ignore non-JSON error payload
  }
  const mapped = mapHttpError(res.status, code)
  if (res.status === 409 && code === 'TTS_PROVIDER_CHANGED' && updatedSpeechProvider) {
    return { ok: false, errorMessage: mapped.errorMessage, updatedSpeechProvider }
  }
  return { ok: false, ...mapped }
}

async function fetchTtsAudioBlob(
  explanation: string,
  language: NarrationLanguage,
  speechProvider: SpeechProvider,
  signal: AbortSignal
): Promise<TtsFetchResult> {
  const res = await fetch('/api/tts', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: explanation, language, speechProvider }),
  })
  if (!res.ok) return parseHttpErrorResponse(res)
  const blob = await res.blob()
  if (!blob || blob.size === 0) {
    return { ok: false, errorMessage: TTS_CODE_MESSAGES.TTS_EMPTY_AUDIO }
  }
  return { ok: true, blob }
}

export function stopActiveMedia(
  audioRef: React.MutableRefObject<HTMLAudioElement | null>,
  abortRef: React.MutableRefObject<AbortController | null>,
  requestSeqRef: React.MutableRefObject<number>
) {
  requestSeqRef.current += 1
  abortRef.current?.abort()
  abortRef.current = null
  if (audioRef.current) {
    audioRef.current.pause()
    audioRef.current.onended = null
    audioRef.current.onerror = null
    audioRef.current.src = ''
    audioRef.current = null
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel()
  }
}

async function playAudioFromUrl(
  objectUrl: string,
  seq: number,
  language: NarrationLanguage,
  speedRef: React.MutableRefObject<PlaybackSpeed>,
  audioRef: React.MutableRefObject<HTMLAudioElement | null>,
  requestSeqRef: React.MutableRefObject<number>,
  cb: AudioStateCallbacks
) {
  if (requestSeqRef.current !== seq) return
  const audio = new Audio(objectUrl)
  audio.playbackRate = speedRef.current
  applyAudioPitchPreservation(audio)
  audio.onended = () => requestSeqRef.current === seq && cb.setStatus('ended')
  audio.onerror = () =>
    requestSeqRef.current === seq &&
    cb.failWith('Audio playback failed in your browser. Click Retry to play.')
  audioRef.current = audio
  try {
    await audio.play()
    if (requestSeqRef.current !== seq) return audio.pause()
    cb.setActiveMode('cloud')
    cb.setStatus('playing')
    cb.setErrorMessage(null)
    cb.setLiveAnnouncement(`Playing ${LANGUAGE_META[language].label} narration.`)
  } catch {
    if (requestSeqRef.current === seq) {
      cb.failWith('Audio playback was blocked by your browser. Click Retry to play.')
    }
  }
}

export async function runCloudFetchAndPlay(params: {
  speechProvider: SpeechProvider
  explanation: string
  language: NarrationLanguage
  cacheRef: React.MutableRefObject<Map<string, string>>
  speedRef: React.MutableRefObject<PlaybackSpeed>
  audioRef: React.MutableRefObject<HTMLAudioElement | null>
  abortRef: React.MutableRefObject<AbortController | null>
  requestSeqRef: React.MutableRefObject<number>
  setCanOfferBrowserFallback: (v: boolean) => void
  onProviderChanged?: (nextProvider: SpeechProvider) => void
  cb: AudioStateCallbacks
}) {
  const { explanation, language, cacheRef, speedRef, audioRef, abortRef, requestSeqRef, cb } =
    params
  const seq = ++requestSeqRef.current
  const cacheKey = `${params.speechProvider}:${language}:${explanation}`
  const cachedUrl = cacheRef.current.get(cacheKey)
  if (cachedUrl) {
    return await playAudioFromUrl(cachedUrl, seq, language, speedRef, audioRef, requestSeqRef, cb)
  }

  const controller = new AbortController()
  abortRef.current = controller
  cb.setStatus('loading')
  cb.setErrorMessage(null)
  cb.setRequiresReload(false)
  params.setCanOfferBrowserFallback(false)
  cb.setLiveAnnouncement(`Preparing ${LANGUAGE_META[language].label} audio.`)
  try {
    const result = await fetchTtsAudioBlob(
      explanation,
      language,
      params.speechProvider,
      controller.signal
    )
    if (requestSeqRef.current !== seq || controller.signal.aborted) return
    if (!result.ok) {
      if (result.updatedSpeechProvider && params.onProviderChanged) {
        params.onProviderChanged(result.updatedSpeechProvider)
        return
      }
      return cb.failWith(result.errorMessage, result.requiresReload)
    }
    const objectUrl = URL.createObjectURL(result.blob)
    cacheRef.current.set(cacheKey, objectUrl)
    await playAudioFromUrl(objectUrl, seq, language, speedRef, audioRef, requestSeqRef, cb)
  } catch (err) {
    if (controller.signal.aborted || requestSeqRef.current !== seq) return
    if (!(err instanceof DOMException && err.name === 'AbortError')) {
      cb.failWith('Could not reach the speech service. Check your connection and try again.')
    }
  }
}

export function runBrowserFallback(
  explanation: string,
  language: NarrationLanguage,
  speedRef: React.MutableRefObject<PlaybackSpeed>,
  requestSeqRef: React.MutableRefObject<number>,
  cb: AudioStateCallbacks
) {
  const voice = findMatchingBrowserVoice(language)
  if (!voice) {
    return cb.failWith(
      `No matching ${LANGUAGE_META[language].label} voice is available in this browser. You can still read the explanation.`
    )
  }
  const seq = ++requestSeqRef.current
  const utterance = new SpeechSynthesisUtterance(normalizeSpeechText(explanation, language))
  utterance.voice = voice
  utterance.lang = voice.lang || LANGUAGE_META[language].bcp47Full
  utterance.rate = speedRef.current
  utterance.onend = () => requestSeqRef.current === seq && cb.setStatus('ended')
  utterance.onerror = () =>
    requestSeqRef.current === seq &&
    cb.failWith('Audio isn’t available right now. You can still read the explanation.')
  if (window.speechSynthesis.paused) window.speechSynthesis.resume()
  window.speechSynthesis.speak(utterance)
  cb.setActiveMode('browser')
  cb.setStatus('playing')
  cb.setErrorMessage(null)
  cb.setLiveAnnouncement(`Playing ${LANGUAGE_META[language].label} browser voice.`)
}

async function resumeCloudAudio(
  audio: HTMLAudioElement,
  seqRef: React.MutableRefObject<number>,
  { setStatus, failWith }: AudioStateCallbacks
) {
  const seq = seqRef.current
  try {
    await audio.play()
    if (seqRef.current === seq) setStatus('playing')
  } catch {
    if (seqRef.current === seq) {
      failWith('Audio playback was blocked by your browser. Click Retry to play.')
    }
  }
}

export function toggleActivePlayback(
  audioEl: HTMLAudioElement | null,
  seqRef: React.MutableRefObject<number>,
  state: AudioStateCallbacks & { activeMode: ActiveMode; status: PlayerStatus },
  startBrowserFallback: () => void
) {
  const { activeMode, status, setStatus } = state
  if (activeMode === 'cloud' && audioEl) {
    if (status === 'playing') {
      audioEl.pause()
      return setStatus('paused')
    }
    if (status === 'ended') audioEl.currentTime = 0
    return resumeCloudAudio(audioEl, seqRef, state)
  }
  if (activeMode === 'browser' && typeof window !== 'undefined' && window.speechSynthesis) {
    if (status === 'playing') {
      window.speechSynthesis.pause()
      return setStatus('paused')
    }
    if (status === 'paused') {
      window.speechSynthesis.resume()
      return setStatus('playing')
    }
    startBrowserFallback()
  }
}

export function applySpeedChange(
  nextSpeed: PlaybackSpeed,
  activeMode: ActiveMode,
  status: PlayerStatus,
  speedRef: React.MutableRefObject<PlaybackSpeed>,
  audioEl: HTMLAudioElement | null,
  setSpeed: (s: PlaybackSpeed) => void,
  startBrowserFallback: () => void
) {
  speedRef.current = nextSpeed
  setSpeed(nextSpeed)
  if (activeMode === 'cloud' && audioEl) {
    audioEl.playbackRate = nextSpeed
    applyAudioPitchPreservation(audioEl)
  } else if (activeMode === 'browser' && (status === 'playing' || status === 'paused')) {
    startBrowserFallback()
  }
}
