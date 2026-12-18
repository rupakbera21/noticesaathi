'use client'

import React from 'react'
import type { SampleCatalogueItem } from './types'

interface SampleNoticePreviewProps {
  item: SampleCatalogueItem
  confirmingReplace: boolean
  onBack: () => void
  onRequestUse: () => void
  onConfirmReplace: () => void
  onCancelReplace: () => void
}

function PreviewFooter({
  confirmingReplace,
  onBack,
  onRequestUse,
  onConfirmReplace,
  onCancelReplace,
}: Omit<SampleNoticePreviewProps, 'item'>) {
  if (confirmingReplace) {
    return (
      <div
        className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between"
        role="alertdialog"
        aria-label="Confirm replacing current notice"
      >
        <p className="text-xs font-medium text-[var(--text-primary)]">
          Replace your current notice text with this synthetic sample?
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancelReplace}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)]"
          >
            Keep current
          </button>
          <button
            type="button"
            onClick={onConfirmReplace}
            className="rounded-lg bg-[var(--primary-action)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)]"
            data-testid="sample-library-confirm-replace"
          >
            Replace notice
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        onClick={onBack}
        className="hidden items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] lg:inline-flex"
      >
        ← Back to library
      </button>
      <button
        type="button"
        onClick={onRequestUse}
        className="ml-auto inline-flex items-center justify-center rounded-lg bg-[var(--primary-action)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] sm:text-sm"
        data-testid="sample-library-use-btn"
      >
        Use this notice
      </button>
    </div>
  )
}

export function SampleNoticePreview(props: SampleNoticePreviewProps) {
  const { item, onBack } = props
  return (
    <div
      className="flex h-full min-h-0 flex-col bg-[var(--surface)]"
      data-testid="sample-library-preview"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--color-primary-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary)]">
              {item.categoryLabel}
            </span>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Synthetic sample
            </span>
          </div>
          <h3 className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)] sm:text-base">
            {item.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] lg:hidden"
          data-testid="sample-library-back"
        >
          ← Back to library
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        <pre className="whitespace-pre-wrap break-words rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas)] p-3.5 font-sans text-xs leading-relaxed text-[var(--text-primary)] sm:p-4 sm:text-sm">
          {item.rawText}
        </pre>
      </div>

      <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-3 sm:px-5">
        <PreviewFooter
          confirmingReplace={props.confirmingReplace}
          onBack={props.onBack}
          onRequestUse={props.onRequestUse}
          onConfirmReplace={props.onConfirmReplace}
          onCancelReplace={props.onCancelReplace}
        />
      </div>
    </div>
  )
}
