'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { NarrationLanguage } from '@/services/tts/normalizeSpeechText'
import {
  AudioConsentCard,
  AudioErrorBanner,
  AudioSpeedControls,
  findMatchingBrowserVoice,
  LANGUAGE_META,
  PauseIcon,
  PlayIcon,
  SpeakerIcon,
  StopIcon,
} from './audioPlayerUtils'
import { PlayerStatus, useExplanationAudio } from './useExplanationAudio'

interface ExplanationAudioPlayerProps {
  speechProvider: SpeechProvider
  explanation: string
  language: NarrationLanguage
  disabled?: boolean
}

function PlayPauseButton({ status, onClick }: { status: PlayerStatus; onClick: () => void }) {
  const label =
    status === 'playing'
      ? 'Pause narration'
      : status === 'paused'
        ? 'Resume narration'
        : 'Replay narration'
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="audio-play-pause-btn"
      aria-label={label}
      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
    >
      {status === 'playing' ? <PauseIcon /> : <PlayIcon />}
      <span>{status === 'playing' ? 'Pause' : status === 'paused' ? 'Resume' : 'Replay'}</span>
    </button>
  )
}

function AudioPlayerPanel({
  language,
  audio,
  onRetry,
}: {
  language: NarrationLanguage
  audio: ReturnType<typeof useExplanationAudio>
  onRetry: () => void
}) {
  return (
    <div
      className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 dark:border-[#252542] dark:bg-[#0e0e1d] space-y-2"
      data-testid="audio-player-controls"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {audio.status === 'loading' ? (
            <span
              className="inline-flex min-h-[36px] items-center gap-2 text-xs font-medium text-indigo-700 dark:text-indigo-300"
              data-testid="audio-loading-state"
            >
              <span className="h-2 w-2 rounded-full bg-indigo-600 motion-safe:animate-pulse" />
              Preparing audio...
            </span>
          ) : (
            audio.status !== 'error' && (
              <PlayPauseButton
                status={audio.status}
                onClick={() => void audio.handlePauseResume()}
              />
            )
          )}

          <button
            type="button"
            onClick={() => {
              audio.cleanupPlayback(true)
              audio.setLiveAnnouncement('Narration stopped.')
            }}
            data-testid="audio-stop-btn"
            aria-label="Stop narration"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-gray-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            <StopIcon />
            <span>Stop</span>
          </button>

          <span
            className="rounded-md bg-indigo-100/80 px-2 py-1 text-[11px] font-semibold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
            data-testid="audio-language-badge"
          >
            {LANGUAGE_META[language].label}
          </span>
        </div>

        {audio.status !== 'error' && (
          <AudioSpeedControls speed={audio.speed} onSpeedChange={audio.handleSpeedChange} />
        )}
      </div>

      {audio.activeMode === 'browser' && audio.status !== 'error' && (
        <p
          className="text-[11px] text-slate-600 dark:text-gray-400"
          data-testid="browser-voice-disclosure"
        >
          Using your browser’s built-in voice (browser or OS speech services may be remote).
        </p>
      )}

      {audio.status === 'error' && audio.errorMessage && (
        <AudioErrorBanner
          errorMessage={audio.errorMessage}
          requiresReload={audio.requiresReload}
          canOfferBrowserFallback={audio.canOfferBrowserFallback}
          onRetry={onRetry}
          onFallback={audio.startBrowserFallback}
        />
      )}
    </div>
  )
}

function ListenButton({
  language,
  hasContent,
  onClick,
}: {
  language: NarrationLanguage
  hasContent: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!hasContent}
      data-testid="listen-explanation-btn"
      aria-label={`Listen to explanation in ${LANGUAGE_META[language].label}`}
      className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/50 cursor-pointer"
    >
      <SpeakerIcon className="h-4 w-4 shrink-0" />
      <span>Listen to explanation</span>
    </button>
  )
}

function ExplanationAudioPlayerInner({
  speechProvider,
  explanation,
  language,
  disabled,
  initialStatus,
  cloudConsented,
  onCloudConsent,
  onProviderChanged,
  onCancelConsent,
  cacheRef,
}: ExplanationAudioPlayerProps & {
  initialStatus?: PlayerStatus
  cloudConsented: boolean
  onCloudConsent: () => void
  onProviderChanged: (nextProvider: SpeechProvider) => void
  onCancelConsent: () => void
  cacheRef: React.MutableRefObject<Map<string, string>>
}) {
  const audio = useExplanationAudio({
    explanation,
    language,
    speechProvider,
    disabled,
    initialStatus,
    onProviderChanged,
    cacheRef,
  })
  const hasContent = explanation.trim().length > 0 && !disabled

  return (
    <div className="space-y-2" data-testid="explanation-audio-player">
      <div className="sr-only" role="status" aria-live="polite">
        {audio.liveAnnouncement}
      </div>

      {audio.status === 'idle' && (
        <ListenButton
          language={language}
          hasContent={hasContent}
          onClick={() => {
            if (!hasContent) return
            if (cloudConsented) void audio.startCloudNarration()
            else {
              audio.setCanOfferBrowserFallback(Boolean(findMatchingBrowserVoice(language)))
              audio.setStatus('consent')
            }
          }}
        />
      )}

      {audio.status === 'consent' && (
        <AudioConsentCard
          speechProvider={speechProvider}
          hasBrowserVoice={audio.canOfferBrowserFallback}
          onConfirmCloud={() => {
            onCloudConsent()
            void audio.startCloudNarration()
          }}
          onUseBrowserVoice={audio.startBrowserFallback}
          onCancel={() => {
            onCancelConsent()
            audio.setStatus('idle')
          }}
        />
      )}

      {audio.status !== 'idle' && audio.status !== 'consent' && (
        <AudioPlayerPanel
          language={language}
          audio={audio}
          onRetry={() => {
            if (cloudConsented) void audio.startCloudNarration()
            else audio.startBrowserFallback()
          }}
        />
      )}
    </div>
  )
}

export function ExplanationAudioPlayer(props: ExplanationAudioPlayerProps) {
  const [providerOverride, setProviderOverride] = useState<{
    base: SpeechProvider
    active: SpeechProvider
    promptConsent: boolean
  } | null>(null)
  const [consentedProvider, setConsentedProvider] = useState<SpeechProvider | null>(null)
  const cacheRef = useRef<Map<string, string>>(new Map())

  const isCurrentOverride = providerOverride?.base === props.speechProvider
  const activeSpeechProvider = isCurrentOverride ? providerOverride.active : props.speechProvider
  const promptConsentOnSwitch = isCurrentOverride ? providerOverride.promptConsent : false

  const clearCache = useCallback(() => {
    for (const url of cacheRef.current.values()) {
      URL.revokeObjectURL?.(url)
    }
    cacheRef.current.clear()
  }, [])

  useEffect(() => {
    window.addEventListener('pagehide', clearCache)
    return () => {
      window.removeEventListener('pagehide', clearCache)
      clearCache()
    }
  }, [clearCache])

  return (
    <ExplanationAudioPlayerInner
      key={`${activeSpeechProvider}:${props.language}:${props.explanation}:${Boolean(props.disabled)}`}
      {...props}
      speechProvider={activeSpeechProvider}
      initialStatus={promptConsentOnSwitch ? 'consent' : 'idle'}
      cloudConsented={consentedProvider === activeSpeechProvider}
      onCloudConsent={() => {
        setProviderOverride(prev => (prev ? { ...prev, promptConsent: false } : null))
        setConsentedProvider(activeSpeechProvider)
      }}
      onProviderChanged={nextProvider =>
        setProviderOverride({
          base: props.speechProvider,
          active: nextProvider,
          promptConsent: true,
        })
      }
      onCancelConsent={() =>
        setProviderOverride(prev => (prev ? { ...prev, promptConsent: false } : null))
      }
      cacheRef={cacheRef}
    />
  )
}
