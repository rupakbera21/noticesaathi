'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React from 'react'
import { useNoticeState } from './useNoticeState'
import { PrivacyReviewDialog } from '@/features/privacy/PrivacyReviewDialog'
import { SampleNoticeButtons, SampleKey } from './SampleNoticeButtons'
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
      Allow Gemini and, if unavailable, Groq to check the text approved in your privacy review.
      Leave unchecked for server-side rules only.
    </label>
  )
}

export function NoticeAnalyzer({ speechProvider }: { speechProvider: SpeechProvider }) {
  const state = useNoticeState(scrollToNoticeInput)
  const { uploadedFile, selectedSample, noticeText } = state

  return (
    <div className="w-full max-w-4xl space-y-6" data-testid="notice-analyzer">
      <SampleNoticeButtons selectedSample={state.selectedSample} onSelect={state.loadSample} />
      <ProcessingConsentToggle
        processing={state.processing}
        onChange={next => {
          state.setProcessing(next)
        }}
      />
      <NoticeInputCard
        noticeText={state.noticeText}
        setNoticeText={t => {
          state.scan.reset()
          state.setNoticeText(t)
          state.setUploadedFile(null)
          state.setSelectedSample(null)
        }}
        uploadedFile={state.uploadedFile}
        onClearUpload={() => {
          state.setUploadedFile(null)
          state.scan.reset()
          state.setNoticeText('')
        }}
        scan={state.scan}
        language={state.language}
        onLanguageChange={state.setLanguage}
        onAnalyze={state.openReview}
        loading={state.loading}
        error={state.error}
      />
      {state.reviewOpen && (
        <PrivacyReviewDialog
          source={state.noticeText}
          language={state.language}
          processing={state.processing}
          choices={state.choices}
          onChoices={state.setChoices}
          onCancel={() => state.setReviewOpen(false)}
          onConfirm={state.confirmReview}
        />
      )}
      {state.selectedSample && !state.analysis && (
        <OfficialSourceCheck key={state.selectedSample} noticeKey={state.selectedSample} />
      )}
      <DocumentPrinterScene
        loading={state.loading}
        analysis={state.displayAnalysis}
        submittedText={state.noticeText}
        uploadedFile={state.uploadedFile}
        onScrollToResult={scrollToResults}
      />
      <NoticeModalsAndResults
        speechProvider={speechProvider}
        analysis={state.analysis}
        reviewed={state.reviewed}
        onMappingChange={state.updateMapping}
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
