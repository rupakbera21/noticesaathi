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
  initialStatus?: PlayerStatus
  onProviderChanged?: (nextProvider: SpeechProvider) => void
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

function useAudioState(language: NarrationLanguage, initialStatus: PlayerStatus = 'idle') {
  const [status, setStatus] = useState<PlayerStatus>(initialStatus)
  const [activeMode, setActiveMode] = useState<ActiveMode>(null)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [requiresReload, setRequiresReload] = useState(false)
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
    setRequiresReload(false)
    setCanOfferBrowserFallback(false)
  }, [])

  const failWith = useCallback(
    (msg: string, reloadRequired = false) => {
      setStatus('error')
      setErrorMessage(msg)
      setRequiresReload(reloadRequired)
      setCanOfferBrowserFallback(Boolean(findMatchingBrowserVoice(language)))
      setLiveAnnouncement('Audio unavailable.')
    },
    [language]
  )

  return {
    status,
    setStatus,
    activeMode,
    speed,
    setSpeed,
    errorMessage,
    requiresReload,
    canOfferBrowserFallback,
    setCanOfferBrowserFallback,
    liveAnnouncement,
    setLiveAnnouncement,
    audioRef,
    abortRef,
    requestSeqRef,
    speedRef,
    cleanupPlayback,
    cb: {
      setStatus,
      setActiveMode,
      setErrorMessage,
      setRequiresReload,
      setLiveAnnouncement,
      failWith,
    },
  }
}

export function useExplanationAudio(params: UseExplanationAudioParams) {
  const { disabled, initialStatus = 'idle', onProviderChanged, ...input } = params
  const { explanation, language } = input
  const state = useAudioState(language, initialStatus)
  const {
    audioRef,
    abortRef,
    requestSeqRef,
    speedRef,
    cleanupPlayback,
    cb,
    setCanOfferBrowserFallback,
  } = state

  useEffect(() => () => cleanupPlayback(false), [cleanupPlayback])
  useBrowserVoicesSync(language, setCanOfferBrowserFallback)

  const playback = { ...cb, activeMode: state.activeMode, status: state.status }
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
      onProviderChanged,
      cb,
    })
  }
  const startBrowserFallback = () => {
    if (!explanation.trim() || disabled) return
    cleanupPlayback(false)
    runBrowserFallback(explanation, language, speedRef, requestSeqRef, cb)
  }

  return {
    ...state,
    handlePauseResume: () =>
      toggleActivePlayback(audioRef.current, requestSeqRef, playback, startBrowserFallback),
    handleSpeedChange: (s: PlaybackSpeed) =>
      applySpeedChange(
        s,
        state.activeMode,
        state.status,
        speedRef,
        audioRef.current,
        state.setSpeed,
        startBrowserFallback
      ),
    startCloudNarration,
    startBrowserFallback,
  }
}
