'use client'

import React from 'react'
import { SampleNoticeButtons, SampleKey } from './SampleNoticeButtons'
import { NoticeInputCard } from './NoticeInputCard'
import { NoticeModalsAndResults, AnalysisResponse } from './NoticeModalsAndResults'
import { DocumentPrinterScene } from './DocumentPrinterScene'
import { OfficialSourceCheck } from '@/features/official-sources/OfficialSourceCheck'
import { PrivacyReviewDialog } from '@/features/privacy/PrivacyReviewDialog'
import { useNoticeState } from './useNoticeState'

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

function NoticeIntake({ state }: { state: ReturnType<typeof useNoticeState> }) {
  return (
    <>
      <SampleNoticeButtons
        selectedSample={state.selectedSample}
        onSelect={(key, text) => state.startCase(text, key, null)}
      />
      <NoticeInputCard
        noticeText={state.noticeText}
        setNoticeText={text => {
          state.setNoticeText(text)
          state.setSelectedSample(null)
        }}
        uploadedFile={state.uploadedFile}
        onClearUpload={() => state.startCase('', null, null)}
        onTextExtracted={(text, name, chars) => state.startCase(text, null, { name, chars })}
        beginUpload={state.beginUpload}
        language={state.language}
        onLanguageChange={state.changeLanguage}
        onAnalyze={state.openReview}
        loading={state.loading}
        error={state.error}
        onError={state.setError}
      />
      {state.reviewOpen && (
        <PrivacyReviewDialog
          source={state.noticeText}
          language={state.language}
          choices={state.choices}
          onChoices={state.setChoices}
          onCancel={state.closeReview}
          onConfirm={state.confirmReview}
        />
      )}
    </>
  )
}

export function NoticeAnalyzer() {
  const state = useNoticeState(scrollToNoticeInput)
  const analysis = state.current?.analysis ?? null

  return (
    <div className="w-full max-w-4xl space-y-6" data-testid="notice-analyzer">
      <NoticeIntake state={state} />
      {state.selectedSample && !analysis && (
        <OfficialSourceCheck key={state.selectedSample} noticeKey={state.selectedSample} />
      )}
      <DocumentPrinterScene
        loading={state.loading}
        analysis={analysis}
        submittedText={state.noticeText}
        uploadedFile={state.uploadedFile}
        onScrollToResult={scrollToResults}
      />
      <NoticeModalsAndResults
        current={state.current}
        noticeContextLabel={getNoticeContextLabel(
          state.uploadedFile,
          state.selectedSample,
          state.noticeText.length
        )}
        onEditNotice={scrollToNoticeInput}
        language={state.language}
        loading={state.loading}
        isDraftModalOpen={state.isDraftModalOpen}
        onLanguageChange={state.changeLanguage}
        onOpenDraftModal={() => state.setIsDraftModalOpen(true)}
        onCloseDraftModal={() => state.setIsDraftModalOpen(false)}
      />
    </div>
  )
}
