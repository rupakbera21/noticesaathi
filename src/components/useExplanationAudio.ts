'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { NarrationLanguage } from '@/services/tts/normalizeSpeechText'
import { findMatchingBrowserVoice, PlaybackSpeed } from './audioPlayerUtils'
import {
  ActiveMode,
  applySpeedChange,
  PlayerStatus,
  runBrowserFallback,
  runCloudFetchAndPlay,
  stopActiveMedia,
  toggleActivePlayback,
} from './audioPlaybackEngine'

export type { ActiveMode, PlayerStatus }

interface UseExplanationAudioParams {
  speechProvider: SpeechProvider
  explanation: string
  language: NarrationLanguage
  disabled?: boolean
  cacheRef: React.MutableRefObject<Map<string, string>>
}

function useBrowserVoicesSync(
  language: NarrationLanguage,
  setCanOfferBrowserFallback: (v: boolean) => void
) {
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return
    const synth = window.speechSynthesis
    const syncVoices = () => setCanOfferBrowserFallback(Boolean(findMatchingBrowserVoice(language)))
    syncVoices()
    if (typeof synth.addEventListener !== 'function') return undefined
    synth.addEventListener('voiceschanged', syncVoices)
    return () => synth.removeEventListener('voiceschanged', syncVoices)
  }, [language, setCanOfferBrowserFallback])
}

export function useExplanationAudio(params: UseExplanationAudioParams) {
  const { disabled, ...input } = params
  const { explanation, language } = input
  const [status, setStatus] = useState<PlayerStatus>('idle')
  const [activeMode, setActiveMode] = useState<ActiveMode>(null)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [canOfferBrowserFallback, setCanOfferBrowserFallback] = useState(false)
  const [liveAnnouncement, setLiveAnnouncement] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const requestSeqRef = useRef(0)
  const speedRef = useRef<PlaybackSpeed>(1)

  const cleanupPlayback = useCallback((resetToIdle = true) => {
    stopActiveMedia(audioRef, abortRef, requestSeqRef)
    if (!resetToIdle) return
    setStatus('idle')
    setActiveMode(null)
    setErrorMessage(null)
    setCanOfferBrowserFallback(false)
  }, [])
  useEffect(() => () => cleanupPlayback(false), [cleanupPlayback])
  useBrowserVoicesSync(language, setCanOfferBrowserFallback)
  const failWith = useCallback(
    (msg: string) => {
      setStatus('error')
      setErrorMessage(msg)
      setCanOfferBrowserFallback(Boolean(findMatchingBrowserVoice(language)))
      setLiveAnnouncement('Audio unavailable.')
    },
    [language]
  )

  const cb = { setStatus, setActiveMode, setErrorMessage, setLiveAnnouncement, failWith }
  const playback = { ...cb, activeMode, status }
  const startCloudNarration = async () => {
    if (!explanation.trim() || disabled) return
    cleanupPlayback(false)
    await runCloudFetchAndPlay({
      ...input,
      speedRef,
      audioRef,
      abortRef,
      requestSeqRef,
      setCanOfferBrowserFallback,
      cb,
    })
  }
  const startBrowserFallback = () => {
    if (!explanation.trim() || disabled) return
    cleanupPlayback(false)
    runBrowserFallback(explanation, language, speedRef, requestSeqRef, cb)
  }

  return {
    status,
    setStatus,
    activeMode,
    speed,
    errorMessage,
    canOfferBrowserFallback,
    setCanOfferBrowserFallback,
    liveAnnouncement,
    setLiveAnnouncement,
    cleanupPlayback,
    startCloudNarration,
    startBrowserFallback,
    handlePauseResume: () =>
      toggleActivePlayback(audioRef.current, requestSeqRef, playback, startBrowserFallback),
    handleSpeedChange: (s: PlaybackSpeed) =>
      applySpeedChange(
        s,
        activeMode,
        status,
        speedRef,
        audioRef.current,
        setSpeed,
        startBrowserFallback
      ),
  }
}
