'use client'

import type { PrivacyContext } from '@/features/privacy/outbound'
import React, { useRef } from 'react'
import { ExportAnalysisInput, ExportSummaryData } from '@/domain/exportSummary'
import {
  formatExportAsHtml,
  formatExportAsMarkdown,
  formatExportAsText,
} from '@/domain/exportFormatters'
import { ExportSummarySections } from './ExportSummarySections'
import { PersonalDetailsReviewCard } from './PersonalDetailsReviewCard'
import { useDialogFocus } from './useDialogFocus'
import { useExportSummaryController } from './useExportSummaryModal'

interface ExportSummaryModalProps extends PrivacyContext {
  analysis: ExportAnalysisInput
  initialDraftText?: string
  onDraftTextChange?: (next: string, masked?: string) => void
  isOpen: boolean
  onClose: () => void
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function downloadFormattedSummary(summary: ExportSummaryData, format: 'md' | 'txt' | 'html') {
  const dateStamp = new Date().toISOString().slice(0, 10)
  if (format === 'md') {
    triggerDownload(
      formatExportAsMarkdown(summary),
      `NoticeSaathi_Summary_${dateStamp}.md`,
      'text/markdown;charset=utf-8'
    )
    return
  }
  if (format === 'html') {
    triggerDownload(
      formatExportAsHtml(summary),
      `NoticeSaathi_Summary_${dateStamp}.html`,
      'text/html;charset=utf-8'
    )
    return
  }
  triggerDownload(
    formatExportAsText(summary),
    `NoticeSaathi_Summary_${dateStamp}.txt`,
    'text/plain;charset=utf-8'
  )
}

function ExportModalHeader({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="flex items-center justify-between border-b pb-4"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">
          Export Notice Summary &amp; CA Preparation Package
        </h3>
        <p className="text-xs text-slate-600 dark:text-gray-400">
          Review personal details, check your document list and CA questions, and edit your draft
          reply before downloading.
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close export modal"
        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white"
        data-testid="close-export-modal-btn"
      >
        ✕
      </button>
    </div>
  )
}

function ExportFooterActions({
  hasReviewed,
  copied,
  onDownload,
  onCopy,
  onClose,
}: {
  hasReviewed: boolean
  copied: boolean
  onDownload: (format: 'md' | 'txt' | 'html') => void
  onCopy: () => void
  onClose: () => void
}) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <p
        className="text-xs font-medium text-[var(--text-secondary)]"
        data-testid="review-required-hint"
      >
        {hasReviewed
          ? 'Personal details reviewed. Ready to download.'
          : 'Confirm personal details above before downloading.'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!hasReviewed}
          onClick={() => onDownload('md')}
          className="rounded-lg bg-[var(--primary-action)] hover:bg-[var(--primary-hover)] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed"
          data-testid="download-md-btn"
        >
          Download .md
        </button>
        <button
          type="button"
          disabled={!hasReviewed}
          onClick={() => onDownload('txt')}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed"
          data-testid="download-txt-btn"
        >
          Download .txt
        </button>
        <button
          type="button"
          disabled={!hasReviewed}
          onClick={() => onDownload('html')}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed"
          data-testid="download-html-btn"
        >
          Download .html
        </button>
        <button
          type="button"
          disabled={!hasReviewed}
          onClick={onCopy}
          className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed"
          data-testid="copy-summary-btn"
        >
          {copied ? '✓ Copied!' : 'Copy Summary'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-slate-100 dark:hover:bg-white/10"
        >
          Close
        </button>
      </div>
    </div>
  )
}

export function ExportSummaryModal({
  analysis,
  initialDraftText,
  onDraftTextChange,
  isOpen,
  onClose,
  reviewed,
  onMappingChange,
}: ExportSummaryModalProps) {
  const dialog = useRef<HTMLDivElement>(null)
  const ctrl = useExportSummaryController(analysis, isOpen, initialDraftText, onDraftTextChange, {
    reviewed,
    onMappingChange,
  })

  useDialogFocus(isOpen, onClose, dialog)
  if (!isOpen) return null

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label="Export Notice Summary and CA Package"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md bg-black/75"
      data-testid="export-summary-modal"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border p-6 shadow-2xl bg-white border-slate-200 dark:bg-[#0F0F1E] dark:border-[#252542]">
        <ExportModalHeader onClose={onClose} />
        {ctrl.error && (
          <p role="alert" className="mt-2 text-xs text-rose-700 dark:text-rose-300">
            {ctrl.error}
          </p>
        )}
        <div className="flex-1 overflow-y-auto py-4 space-y-4">
          <PersonalDetailsReviewCard
            details={ctrl.personalDetails}
            isReceiptBased={Boolean(analysis.notice.isReceiptBased)}
            confirmed={ctrl.hasReviewed}
            onChange={ctrl.setPersonalDetails}
            onConfirmChange={ctrl.setHasReviewed}
          />
          <ExportSummarySections
            summary={ctrl.summary}
            checklist={ctrl.checklist}
            questions={ctrl.questions}
            draftText={ctrl.draftText}
            draftLoading={ctrl.draftLoading}
            hasNewerDraft={ctrl.hasNewerDraft}
            onAcceptNewerDraft={ctrl.acceptNewerDraft}
            onToggleChecklist={id =>
              ctrl.setChecklist(prev =>
                prev.map(item => (item.id === id ? { ...item, checked: !item.checked } : item))
              )
            }
            onAddChecklistItem={label =>
              ctrl.setChecklist(prev => [
                ...prev,
                { id: `doc-${prev.length + 1}`, label, source: 'Added by user', checked: true },
              ])
            }
            onAddQuestion={q => ctrl.setQuestions(prev => [...prev, q])}
            onDraftChange={ctrl.updateDraft}
            onGenerateStructuredDraft={ctrl.handleGenerateStructuredDraft}
          />
        </div>
        <ExportFooterActions
          hasReviewed={ctrl.hasReviewed}
          copied={ctrl.copied}
          onDownload={format => ctrl.hasReviewed && downloadFormattedSummary(ctrl.summary, format)}
          onCopy={ctrl.handleCopy}
          onClose={onClose}
        />
      </div>
    </div>
  )
}
