'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React, { useState, useEffect } from 'react'
import { SampleNoticeButtons, SampleKey, getSampleNoticeText } from './SampleNoticeButtons'
import { NoticeInputCard } from './NoticeInputCard'
import { NoticeModalsAndResults, AnalysisResponse } from './NoticeModalsAndResults'
import { DocumentPrinterScene } from './DocumentPrinterScene'
import { OfficialSourceCheck } from '@/features/official-sources/OfficialSourceCheck'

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

function useSampleSelection(load: (key: SampleKey, text: string) => void) {
  useEffect(() => {
    const handleLoadSample = (e: Event) => {
      const customEvent = e as CustomEvent<SampleKey>
      const key = customEvent.detail
      const sampleText = getSampleNoticeText(key)
      if (sampleText) {
        load(key, sampleText)
        scrollToNoticeInput()
      }
    }
    window.addEventListener('noticesaathi:load-sample', handleLoadSample)
    return () => window.removeEventListener('noticesaathi:load-sample', handleLoadSample)
  }, [load])
}
function ProcessingConsentToggle({
  processing,
  onChange,
}: {
  processing: 'rules' | 'providers'
  onChange: (next: 'rules' | 'providers') => void
}) {
  return (
    <label className="block text-sm">
      <input
        type="checkbox"
        checked={processing === 'providers'}
        onChange={e => onChange(e.target.checked ? 'providers' : 'rules')}
      />{' '}
      Allow Gemini and, if unavailable, Groq to check the original unmasked text. Leave unchecked
      for server-side rules only.
    </label>
  )
}

async function submitNoticeAnalysis(params: {
  noticeText: string
  processing: 'rules' | 'providers'
  language: 'en' | 'hi' | 'bn'
  signal: AbortSignal
}) {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    signal: params.signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      noticeText: params.noticeText,
      processing: params.processing,
      language: params.language,
    }),
  })
  const data = (await res.json()) as AnalysisResponse
  if (!res.ok)
    throw new Error((data as unknown as { error?: string }).error || 'Failed to analyze notice')
  return {
    ...data,
    analysisId:
      data.analysisId ??
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
  }
}

function useNoticeModals(analysis: AnalysisResponse | null) {
  const [isDraftModalOpen, setIsDraftModalOpen] = useState(false)
  const [isExportModalOpen, setIsExportModalOpen] = useState(false)
  const [draftReplyText, setDraftReplyText] = useState('')
  const analysisRef = React.useRef<AnalysisResponse | null>(analysis)
  useEffect(() => {
    analysisRef.current = analysis
  }, [analysis])
  const resetModals = React.useCallback(() => {
    analysisRef.current = null
    setIsDraftModalOpen(false)
    setIsExportModalOpen(false)
    setDraftReplyText('')
  }, [])
  const updateDraftForCurrent = React.useCallback(
    (next: string) => {
      if (analysisRef.current === analysis) setDraftReplyText(next)
    },
    [analysis]
  )
  return {
    isDraftModalOpen,
    setIsDraftModalOpen,
    isExportModalOpen,
    setIsExportModalOpen,
    draftReplyText,
    updateDraftForCurrent,
    resetModals,
  }
}

function useNoticeState() {
  const current = React.useRef<AbortController | null>(null)
  const [processing, setProcessing] = useState<'rules' | 'providers'>('rules')
  const [noticeText, setNoticeText] = useState('')
  const [selectedSample, setSelectedSample] = useState<SampleKey | null>(null)
  const [uploadedFile, setUploadedFile] = useState<{ name: string; chars: number } | null>(null)
  const [language, setLanguage] = useState<'en' | 'hi' | 'bn'>('en')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null)
  const modals = useNoticeModals(analysis)
  const { resetModals } = modals

  const invalidate = React.useCallback(() => {
    current.current?.abort()
    setAnalysis(null)
    setLoading(false)
    resetModals()
    setError(null)
  }, [resetModals])

  useSampleSelection(
    React.useCallback(
      (key, t) => {
        setSelectedSample(key)
        setNoticeText(t)
        setUploadedFile(null)
        invalidate()
      },
      [invalidate]
    )
  )

  const handleAnalyze = async () => {
    if (noticeText.trim().length < 20) {
      setError('Please enter at least 20 characters of the notice text.')
      return
    }
    invalidate()
    const request = new AbortController()
    current.current = request
    setLoading(true)
    try {
      const data = await submitNoticeAnalysis({
        noticeText,
        processing,
        language,
        signal: request.signal,
      })
      if (!request.signal.aborted) setAnalysis(data)
    } catch (err: unknown) {
      if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Analysis failed')
    } finally {
      if (!request.signal.aborted) setLoading(false)
    }
  }

  return {
    noticeText,
    processing,
    setProcessing,
    invalidate,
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
    ...modals,
    handleAnalyze,
  }
}

export function NoticeAnalyzer({ speechProvider }: { speechProvider: SpeechProvider }) {
  const state = useNoticeState()
  const { uploadedFile, selectedSample, noticeText } = state

  return (
    <div className="w-full max-w-4xl space-y-6" data-testid="notice-analyzer">
      <SampleNoticeButtons
        selectedSample={state.selectedSample}
        onSelect={(key, t) => {
          state.setSelectedSample(key)
          state.invalidate()
          state.setNoticeText(t)
          state.setUploadedFile(null)
        }}
      />
      <ProcessingConsentToggle
        processing={state.processing}
        onChange={next => {
          state.invalidate()
          state.setProcessing(next)
        }}
      />
      <NoticeInputCard
        noticeText={state.noticeText}
        setNoticeText={t => {
          state.invalidate()
          state.setNoticeText(t)
          state.setUploadedFile(null)
          state.setSelectedSample(null)
        }}
        uploadedFile={state.uploadedFile}
        onClearUpload={() => {
          state.setUploadedFile(null)
          state.invalidate()
          state.setNoticeText('')
        }}
        onTextExtracted={(txt, fn, count) => {
          state.setNoticeText(txt)
          state.setUploadedFile({ name: fn, chars: count })
          state.setSelectedSample(null)
          state.invalidate()
        }}
        language={state.language}
        onLanguageChange={state.setLanguage}
        onAnalyze={() => state.handleAnalyze()}
        loading={state.loading}
        error={state.error}
        onError={msg => state.setError(msg)}
      />
      {state.selectedSample && !state.analysis && (
        <OfficialSourceCheck key={state.selectedSample} noticeKey={state.selectedSample} />
      )}
      <DocumentPrinterScene
        loading={state.loading}
        analysis={state.analysis}
        submittedText={state.noticeText}
        uploadedFile={state.uploadedFile}
        onScrollToResult={scrollToResults}
      />
      <NoticeModalsAndResults
        speechProvider={speechProvider}
        analysis={state.analysis}
        noticeContextLabel={getNoticeContextLabel(uploadedFile, selectedSample, noticeText.length)}
        isDocumentExtraction={Boolean(uploadedFile)}
        onEditNotice={scrollToNoticeInput}
        language={state.language}
        loading={state.loading}
        isDraftModalOpen={state.isDraftModalOpen}
        isExportModalOpen={state.isExportModalOpen}
        draftReplyText={state.draftReplyText}
        onLanguageChange={state.setLanguage}
        onOpenDraftModal={() => state.setIsDraftModalOpen(true)}
        onCloseDraftModal={() => state.setIsDraftModalOpen(false)}
        onOpenExportModal={() => state.setIsExportModalOpen(true)}
        onCloseExportModal={() => state.setIsExportModalOpen(false)}
        onDraftReplyTextChange={state.updateDraftForCurrent}
      />
    </div>
  )
}
