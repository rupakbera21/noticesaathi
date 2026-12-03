'use client'

import React, { useState, useEffect } from 'react'
import { SampleNoticeButtons, SampleKey, getSampleNoticeText } from './SampleNoticeButtons'
import { NoticeInputCard } from './NoticeInputCard'
import { NoticeModalsAndResults, AnalysisResponse } from './NoticeModalsAndResults'
import { DocumentPrinterScene } from './DocumentPrinterScene'
import { useScanUpload } from '@/features/scan/useScanUpload'

export type { AnalysisResponse }

function getNoticeContextLabel(
  uploadedFile: { name: string; chars: number } | null,
  selectedSample: SampleKey | null,
  noticeTextLength: number
) {
  if (uploadedFile) {
    return `Uploaded File: ${uploadedFile.name} (${uploadedFile.chars.toLocaleString('en-IN')} chars)`
  }
  if (selectedSample) {
    return `Synthetic Sample: ${selectedSample.toUpperCase()} (${noticeTextLength.toLocaleString('en-IN')} chars)`
  }
  return `Notice Input (${noticeTextLength.toLocaleString('en-IN')} chars)`
}

function scrollToNoticeInput() {
  const el = document.getElementById('notice-input')
  if (el) {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' })
    el.focus()
  }
}

function scrollToResults() {
  const el = document.getElementById('analysis-results-section')
  if (el) {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' })
  }
}

function useSampleEvent(resetScan: () => void, load: (key: SampleKey, text: string) => void) {
  useEffect(() => {
    const handleLoadSample = (e: Event) => {
      const { detail: key } = e as CustomEvent<SampleKey>
      const text = getSampleNoticeText(key)
      if (!text) return
      resetScan()
      load(key, text)
      requestAnimationFrame(scrollToNoticeInput)
    }
    window.addEventListener('noticesaathi:load-sample', handleLoadSample)
    return () => window.removeEventListener('noticesaathi:load-sample', handleLoadSample)
  }, [resetScan, load])
}

function useNoticeState() {
  const [noticeText, setNoticeText] = useState('')
  const [selectedSample, setSelectedSample] = useState<SampleKey | null>(null)
  const [uploadedFile, setUploadedFile] = useState<{ name: string; chars: number } | null>(null)
  const [language, setLanguage] = useState<'en' | 'hi' | 'bn'>('en')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null)
  const [isDraftModalOpen, setIsDraftModalOpen] = useState(false)

  const scan = useScanUpload(language, {
    onStart: () => {
      setUploadedFile(null)
      setNoticeText('')
      setSelectedSample(null)
      setAnalysis(null)
      setIsDraftModalOpen(false)
      setError(null)
    },
    onText: (text, filename) => {
      setNoticeText(text)
      setUploadedFile({ name: filename, chars: text.length })
    },
  })
  const resetScan = scan.reset

  useSampleEvent(resetScan, (key, sampleText) => {
    setSelectedSample(key)
    setNoticeText(sampleText)
    setUploadedFile(null)
    setAnalysis(null)
    setIsDraftModalOpen(false)
    setError(null)
  })

  const handleAnalyze = async (selectedLang: 'en' | 'hi' | 'bn' = language) => {
    if (scan.filename) return
    if (noticeText.trim().length < 20) {
      setError('Please enter at least 20 characters of the notice text.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ noticeText, language: selectedLang }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to analyze notice')
      setAnalysis(data)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Analysis failed')
    } finally {
      setLoading(false)
    }
  }

  return {
    scan,
    noticeText,
    setNoticeText,
    selectedSample,
    setSelectedSample,
    uploadedFile,
    setUploadedFile,
    language,
    setLanguage,
    loading,
    error,
    setError,
    analysis,
    setAnalysis,
    isDraftModalOpen,
    setIsDraftModalOpen,
    handleAnalyze,
  }
}

export function NoticeAnalyzer() {
  const state = useNoticeState()

  return (
    <div className="w-full max-w-4xl space-y-6" data-testid="notice-analyzer">
      <SampleNoticeButtons
        selectedSample={state.selectedSample}
        onSelect={(key, t) => {
          state.scan.reset()
          state.setSelectedSample(key)
          state.setNoticeText(t)
          state.setUploadedFile(null)
          state.setAnalysis(null)
        }}
      />
      <NoticeInputCard
        noticeText={state.noticeText}
        setNoticeText={t => {
          state.setNoticeText(t)
          state.setSelectedSample(null)
        }}
        uploadedFile={state.uploadedFile}
        onClearUpload={() => {
          state.setUploadedFile(null)
          state.setNoticeText('')
        }}
        scan={state.scan}
        language={state.language}
        onLanguageChange={l => {
          state.setLanguage(l)
          if (state.analysis) state.handleAnalyze(l)
        }}
        onAnalyze={() => state.handleAnalyze()}
        loading={state.loading}
        error={state.error}
      />
      <DocumentPrinterScene
        loading={state.loading}
        analysis={state.analysis}
        submittedText={state.noticeText}
        uploadedFile={state.uploadedFile}
        onScrollToResult={scrollToResults}
      />
      <NoticeModalsAndResults
        analysis={state.analysis}
        noticeContextLabel={getNoticeContextLabel(
          state.uploadedFile,
          state.selectedSample,
          state.noticeText.length
        )}
        onEditNotice={scrollToNoticeInput}
        language={state.language}
        loading={state.loading}
        isDraftModalOpen={state.isDraftModalOpen}
        onLanguageChange={l => {
          state.setLanguage(l)
          state.handleAnalyze(l)
        }}
        onOpenDraftModal={() => state.setIsDraftModalOpen(true)}
        onCloseDraftModal={() => state.setIsDraftModalOpen(false)}
      />
    </div>
  )
}
