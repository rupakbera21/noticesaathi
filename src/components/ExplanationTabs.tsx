'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React from 'react'
import { FormattedExplanation } from './FormattedExplanation'
import { ExplanationAudioPlayer } from './ExplanationAudioPlayer'

interface ExplanationTabsProps {
  speechProvider: SpeechProvider
  initialExplanation: string
  narrationExplanation?: string
  onLanguageChange: (lang: 'en' | 'hi' | 'bn') => void
  currentLanguage: 'en' | 'hi' | 'bn'
  loading: boolean
}

function LanguageTabButtons({
  activeTab,
  onTabClick,
}: {
  activeTab: 'en' | 'hi' | 'bn'
  onTabClick: (lang: 'en' | 'hi' | 'bn') => void
}) {
  const tabs: Array<{ id: 'en' | 'hi' | 'bn'; label: string }> = [
    { id: 'en', label: 'English' },
    { id: 'hi', label: 'हिन्दी (Hindi)' },
    { id: 'bn', label: 'বাংলা (Bengali)' },
  ]

  return (
    <div className="flex rounded-lg bg-slate-100 dark:bg-black/40 p-1" role="tablist">
      {tabs.map(tab => (
        <button
          key={tab.id}
          role="tab"
          id={'explain-' + tab.id}
          aria-controls="explain-panel"
          tabIndex={activeTab === tab.id ? 0 : -1}
          onKeyDown={e => {
            const i = tabs.indexOf(tab)
            const next = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key]
            if (next === undefined) return
            e.preventDefault()
            const id = tabs[next]!.id
            onTabClick(id)
            document.getElementById('explain-' + id)?.focus()
          }}
          aria-selected={activeTab === tab.id}
          className={`rounded-md px-3 py-1 text-xs font-semibold transition-all ${
            activeTab === tab.id
              ? 'bg-indigo-600 text-white shadow-xs font-bold'
              : 'text-slate-600 hover:text-slate-900 dark:text-gray-400 dark:hover:text-white font-medium'
          }`}
          onClick={() => onTabClick(tab.id)}
          data-testid={`tab-${tab.id}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export function ExplanationTabs({
  speechProvider,
  initialExplanation,
  narrationExplanation,
  onLanguageChange,
  currentLanguage,
  loading,
}: ExplanationTabsProps) {
  return (
    <div
      className="w-full rounded-2xl border p-5 backdrop-blur-md shadow-xs"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: 'var(--color-border)',
      }}
      data-testid="explanation-tabs"
    >
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
        style={{ borderColor: 'var(--color-border)' }}
      >
        <h3 className="text-sm font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          Plain-Language Legal Explanation
        </h3>
        <LanguageTabButtons activeTab={currentLanguage} onTabClick={onLanguageChange} />
      </div>

      {!loading && initialExplanation && (
        <div className="mt-3">
          <ExplanationAudioPlayer
            speechProvider={speechProvider}
            explanation={narrationExplanation ?? initialExplanation}
            language={currentLanguage}
            disabled={loading}
          />
        </div>
      )}

      <div
        className="mt-4 min-h-[120px] text-sm leading-relaxed text-slate-800 dark:text-gray-200"
        role="tabpanel"
        id="explain-panel"
        aria-labelledby={'explain-' + currentLanguage}
        lang={currentLanguage}
        data-testid="explanation-content"
      >
        {loading ? (
          <div className="flex h-24 items-center justify-center text-xs text-gray-400 animate-pulse">
            Generating explanation in selected language...
          </div>
        ) : (
          <FormattedExplanation text={initialExplanation} />
        )}
      </div>
    </div>
  )
}
