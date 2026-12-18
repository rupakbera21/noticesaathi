'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React, { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useNoticeState, type SelectedLibrarySample } from './useNoticeState'
import { PrivacyReviewDialog } from '@/features/privacy/PrivacyReviewDialog'
import { SampleNoticeButtons, SampleKey } from './SampleNoticeButtons'
import { NoticeInputCard } from './NoticeInputCard'
import { NoticeModalsAndResults, AnalysisResponse } from './NoticeModalsAndResults'
import { DocumentPrinterScene } from './DocumentPrinterScene'
import { OfficialSourceCheck } from '@/features/official-sources/OfficialSourceCheck'

const SampleNoticeLibraryDialog = dynamic(
  () =>
    import('@/features/samples/SampleNoticeLibraryDialog').then(m => m.SampleNoticeLibraryDialog),
  { ssr: false }
)

export type { AnalysisResponse }

function getNoticeContextLabel(
  uploadedFile: { name: string; chars: number } | null,
  selectedSample: SampleKey | null,
  selectedLibrarySample: SelectedLibrarySample | null,
  noticeTextLength: number
) {
  if (uploadedFile) {
    return `Uploaded File: ${uploadedFile.name} (${uploadedFile.chars.toLocaleString('en-IN')} chars)`
  }
  if (selectedSample) {
    return `Synthetic Sample: ${selectedSample.toUpperCase()} (${noticeTextLength.toLocaleString('en-IN')} chars)`
  }
  if (selectedLibrarySample) {
    return `Synthetic Sample: ${selectedLibrarySample.categoryLabel} (${noticeTextLength.toLocaleString('en-IN')} chars)`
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

function SelectedLibrarySampleBanner({
  sample,
  onBrowseAnother,
}: {
  sample: SelectedLibrarySample
  onBrowseAnother: () => void
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--color-primary-subtle)] px-3.5 py-2 text-xs text-[var(--color-primary-text)] dark:text-[var(--text-primary)]"
      data-testid="selected-library-sample-badge"
    >
      <span>
        <strong>Synthetic sample selected:</strong> {sample.title} ({sample.categoryLabel})
      </span>
      <button
        type="button"
        onClick={onBrowseAnother}
        className="font-semibold text-[var(--color-primary-text)] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:text-[var(--accent)] dark:focus-visible:outline-[var(--accent)]"
      >
        Browse another
      </button>
    </div>
  )
}

function NoticeLibrarySection({
  libraryOpen,
  libraryTotal,
  hasExistingInput,
  workVersion,
  selectedLibrarySample,
  onOpen,
  onClose,
  onUseNotice,
}: {
  libraryOpen: boolean
  libraryTotal: number
  hasExistingInput: boolean
  workVersion: symbol
  selectedLibrarySample: SelectedLibrarySample | null
  onOpen: () => void
  onClose: () => void
  onUseNotice: (item: import('@/features/samples/types').SampleCatalogueItem) => void
}) {
  return (
    <>
      {libraryOpen && (
        <SampleNoticeLibraryDialog
          isOpen={libraryOpen}
          libraryTotal={libraryTotal}
          hasExistingInput={hasExistingInput}
          workVersion={workVersion}
          onClose={onClose}
          onUseNotice={onUseNotice}
        />
      )}
      {selectedLibrarySample && (
        <SelectedLibrarySampleBanner sample={selectedLibrarySample} onBrowseAnother={onOpen} />
      )}
    </>
  )
}

function QuickSampleOverwriteBanner({
  pending,
  onKeep,
  onConfirm,
}: {
  pending: { key: SampleKey; text: string }
  onKeep: () => void
  onConfirm: () => void
}) {
  return (
    <div
      role="alertdialog"
      aria-label="Confirm replacing current notice"
      className="flex flex-col gap-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-raised)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-xs font-medium text-[var(--text-primary)]">
        Replace your current notice or scan with the {pending.key.toUpperCase()} synthetic sample?
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onKeep}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)]"
        >
          Keep current
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg bg-[var(--primary-action)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)]"
          data-testid="quick-sample-confirm-replace"
        >
          Replace notice
        </button>
      </div>
    </div>
  )
}

function NoticeResultsStage({
  state,
  libraryOpen,
  speechProvider,
}: {
  state: ReturnType<typeof useNoticeState>
  libraryOpen: boolean
  speechProvider: SpeechProvider
}) {
  const { uploadedFile, selectedSample, selectedLibrarySample, noticeText } = state
  return (
    <>
      {state.reviewOpen && !libraryOpen && (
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
        noticeContextLabel={getNoticeContextLabel(
          uploadedFile,
          selectedSample,
          selectedLibrarySample,
          noticeText.length
        )}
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
    </>
  )
}

export function NoticeAnalyzer({
  speechProvider,
  libraryTotal = 104,
}: {
  speechProvider: SpeechProvider
  libraryTotal?: number
}) {
  const [libraryOpen, setLibraryOpen] = useState(false)
  const state = useNoticeState(scrollToNoticeInput, libraryOpen)
  const { selectedLibrarySample } = state
  // A scan hides the textarea until React commits the replacement.
  useEffect(() => {
    if (selectedLibrarySample) scrollToNoticeInput()
  }, [selectedLibrarySample])

  return (
    <div className="w-full max-w-4xl space-y-6" data-testid="notice-analyzer">
      <SampleNoticeButtons
        selectedSample={state.selectedSample}
        onSelect={state.loadSample}
        libraryTotal={libraryTotal}
        onOpenLibrary={() => setLibraryOpen(true)}
      />
      {state.pendingQuickSample && (
        <QuickSampleOverwriteBanner
          pending={state.pendingQuickSample}
          onKeep={state.cancelQuickSample}
          onConfirm={state.confirmQuickSample}
        />
      )}
      <NoticeLibrarySection
        libraryOpen={libraryOpen}
        libraryTotal={libraryTotal}
        hasExistingInput={state.hasExistingWork}
        workVersion={state.workVersion}
        selectedLibrarySample={selectedLibrarySample}
        onOpen={() => setLibraryOpen(true)}
        onClose={() => setLibraryOpen(false)}
        onUseNotice={item => {
          setLibraryOpen(false)
          state.loadLibrarySample(item)
        }}
      />
      <ProcessingConsentToggle processing={state.processing} onChange={state.setProcessing} />
      <NoticeInputCard
        noticeText={state.noticeText}
        setNoticeText={state.updatePastedOrEditedText}
        uploadedFile={state.uploadedFile}
        onClearUpload={() => {
          state.setUploadedFile(null)
          state.scan.reset()
          state.setNoticeText('')
          state.setSelectedLibrarySample(null)
          state.setProcessing('rules')
        }}
        scan={state.scan}
        language={state.language}
        onLanguageChange={state.setLanguage}
        onAnalyze={state.openReview}
        loading={state.loading}
        error={state.error}
      />
      <NoticeResultsStage state={state} libraryOpen={libraryOpen} speechProvider={speechProvider} />
    </div>
  )
}
