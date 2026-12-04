'use client'

import { SPEECH_PROVIDERS, type SpeechProvider } from '@/services/tts/providerDisclosure'
import React from 'react'
import type { NarrationLanguage } from '@/services/tts/normalizeSpeechText'

export type PlaybackSpeed = 0.75 | 1 | 1.25 | 1.5
export const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.75, 1, 1.25, 1.5]

export const LANGUAGE_META: Record<
  NarrationLanguage,
  { label: string; bcp47Prefix: string; bcp47Full: string }
> = {
  en: { label: 'English (India)', bcp47Prefix: 'en', bcp47Full: 'en-IN' },
  hi: { label: 'हिन्दी (Hindi)', bcp47Prefix: 'hi', bcp47Full: 'hi-IN' },
  bn: { label: 'বাংলা (Bengali)', bcp47Prefix: 'bn', bcp47Full: 'bn-IN' },
}

export function SpeakerIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  )
}

export function PlayIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <polygon points="6 4 20 12 6 20 6 4" />
    </svg>
  )
}

export function PauseIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
  )
}

export function StopIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="1.5" />
    </svg>
  )
}

export function findMatchingBrowserVoice(language: NarrationLanguage): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null
  const voices = window.speechSynthesis.getVoices()
  if (!voices || voices.length === 0) return null

  const meta = LANGUAGE_META[language]
  const exact = voices.find(v => v.lang.toLowerCase() === meta.bcp47Full.toLowerCase())
  if (exact) return exact

  return (
    voices.find(
      v =>
        v.lang.toLowerCase().startsWith(`${meta.bcp47Prefix}-`) ||
        v.lang.toLowerCase() === meta.bcp47Prefix
    ) ?? null
  )
}

export function applyAudioPitchPreservation(audio: HTMLAudioElement): void {
  const anyAudio = audio as HTMLAudioElement & {
    preservesPitch?: boolean
    mozPreservesPitch?: boolean
    webkitPreservesPitch?: boolean
  }
  if ('preservesPitch' in anyAudio) anyAudio.preservesPitch = true
  if ('mozPreservesPitch' in anyAudio) anyAudio.mozPreservesPitch = true
  if ('webkitPreservesPitch' in anyAudio) anyAudio.webkitPreservesPitch = true
}

export function AudioConsentCard({
  speechProvider,
  hasBrowserVoice,
  onConfirmCloud,
  onUseBrowserVoice,
  onCancel,
}: {
  speechProvider: SpeechProvider
  hasBrowserVoice: boolean
  onConfirmCloud: () => void
  onUseBrowserVoice: () => void
  onCancel: () => void
}) {
  return (
    <div
      className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-slate-800 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-gray-200 space-y-2.5"
      data-testid="audio-privacy-disclosure"
    >
      <p className="leading-relaxed">
        <strong>{SPEECH_PROVIDERS[speechProvider].name}</strong> receives the displayed explanation
        after it is formatted for speech, including any personal or unmasked details in the text.
        Raw notice files and identifier mappings are not sent.{' '}
        {SPEECH_PROVIDERS[speechProvider].retention}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onConfirmCloud}
          data-testid="confirm-cloud-audio-btn"
          className="min-h-[36px] rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
        >
          Play audio
        </button>
        {hasBrowserVoice && (
          <button
            type="button"
            onClick={onUseBrowserVoice}
            data-testid="use-browser-voice-btn"
            className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-gray-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            Use browser voice
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[36px] rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-400 dark:hover:text-white cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

export function AudioSpeedControls({
  speed,
  onSpeedChange,
}: {
  speed: PlaybackSpeed
  onSpeedChange: (s: PlaybackSpeed) => void
}) {
  return (
    <div
      className="flex items-center gap-1"
      role="group"
      aria-label="Playback speed"
      data-testid="audio-speed-controls"
    >
      {PLAYBACK_SPEEDS.map(s => (
        <button
          key={s}
          type="button"
          onClick={() => onSpeedChange(s)}
          aria-pressed={speed === s}
          data-testid={`audio-speed-${s}`}
          className={`min-h-[32px] rounded-md px-2 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer ${
            speed === s
              ? 'bg-indigo-600 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-gray-300 dark:hover:bg-slate-800'
          }`}
        >
          {s}×
        </button>
      ))}
    </div>
  )
}

export function AudioErrorBanner({
  errorMessage,
  requiresReload = false,
  canOfferBrowserFallback,
  onRetry,
  onReload,
  onFallback,
}: {
  errorMessage: string
  requiresReload?: boolean
  canOfferBrowserFallback: boolean
  onRetry: () => void
  onReload?: () => void
  onFallback: () => void
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300"
      role="alert"
      data-testid="audio-error-state"
    >
      <span>{errorMessage}</span>
      <div className="flex flex-wrap items-center gap-2">
        {requiresReload ? (
          <button
            type="button"
            onClick={() => (onReload ?? (() => window.location.reload()))()}
            data-testid="audio-reload-btn"
            className="min-h-[32px] rounded-md border border-amber-400 px-2.5 py-1 text-xs font-semibold hover:bg-amber-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-amber-700 dark:hover:bg-amber-950/40 cursor-pointer"
          >
            Reload page
          </button>
        ) : (
          <button
            type="button"
            onClick={onRetry}
            data-testid="audio-retry-btn"
            className="min-h-[32px] rounded-md border border-amber-400 px-2.5 py-1 text-xs font-semibold hover:bg-amber-100/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-amber-700 dark:hover:bg-amber-950/40 cursor-pointer"
          >
            Retry
          </button>
        )}
        {canOfferBrowserFallback && (
          <button
            type="button"
            onClick={onFallback}
            data-testid="audio-fallback-btn"
            className="min-h-[32px] rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 cursor-pointer"
          >
            Use browser voice
          </button>
        )}
      </div>
    </div>
  )
}
