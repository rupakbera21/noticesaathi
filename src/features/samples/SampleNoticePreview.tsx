'use client'

import React, { useEffect, useRef } from 'react'
import type { SampleCatalogueItem } from './types'

interface SampleNoticePreviewProps {
  item: SampleCatalogueItem
  confirmingReplace: boolean
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>
  onBack: () => void
  onRequestUse: () => void
  onConfirmReplace: () => void
  onCancelReplace: () => void
}

function PreviewFooter({
  itemTitle,
  itemCategoryLabel,
  confirmingReplace,
  keepCurrentRef,
  useButtonRef,
  onBack,
  onRequestUse,
  onConfirmReplace,
  onCancelReplace,
}: Omit<SampleNoticePreviewProps, 'item' | 'scrollContainerRef'> & {
  itemTitle: string
  itemCategoryLabel: string
  keepCurrentRef: React.RefObject<HTMLButtonElement | null>
  useButtonRef: React.RefObject<HTMLButtonElement | null>
}) {
  if (confirmingReplace) {
    return (
      <div
        className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between"
        role="alertdialog"
        aria-label="Confirm replacing current notice"
      >
        <p className="text-xs font-medium text-[var(--text-primary)]">
          Replace your current notice with &ldquo;{itemTitle}&rdquo; ({itemCategoryLabel})?
        </p>
        <div className="flex items-center gap-2">
          <button
            ref={keepCurrentRef}
            type="button"
            onClick={onCancelReplace}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)]"
          >
            Keep current
          </button>
          <button
            type="button"
            onClick={onConfirmReplace}
            className="rounded-lg bg-[var(--primary-action)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)]"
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
        className="hidden items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)] lg:inline-flex"
      >
        ← Back to library
      </button>
      <button
        ref={useButtonRef}
        type="button"
        onClick={onRequestUse}
        className="ml-auto inline-flex items-center justify-center rounded-lg bg-[var(--primary-action)] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)] sm:text-sm"
        data-testid="sample-library-use-btn"
      >
        Use this notice
      </button>
    </div>
  )
}

function usePreviewEffects(params: {
  itemId: string
  confirmingReplace: boolean
  scrollRef: React.RefObject<HTMLDivElement | null>
  keepCurrentRef: React.RefObject<HTMLButtonElement | null>
  useButtonRef: React.RefObject<HTMLButtonElement | null>
  onCancelReplace: () => void
}) {
  const { itemId, confirmingReplace, scrollRef, keepCurrentRef, useButtonRef, onCancelReplace } =
    params
  const wasConfirmingRef = useRef(false)

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [itemId, scrollRef])

  useEffect(() => {
    if (confirmingReplace) {
      keepCurrentRef.current?.focus()
    } else if (wasConfirmingRef.current && document.activeElement === document.body) {
      // Restore focus when the focused confirmation button was removed.
      // If the user is typing or filtering instead, leave focus there.
      useButtonRef.current?.focus()
    }
    wasConfirmingRef.current = confirmingReplace
  }, [confirmingReplace, keepCurrentRef, useButtonRef])

  useEffect(() => {
    if (!confirmingReplace) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onCancelReplace()
    }
    window.addEventListener('keydown', handleEscape, true)
    return () => window.removeEventListener('keydown', handleEscape, true)
  }, [confirmingReplace, onCancelReplace])
}

export function SampleNoticePreview(props: SampleNoticePreviewProps) {
  const { item, confirmingReplace, onBack, onCancelReplace } = props
  const internalScrollRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = props.scrollContainerRef ?? internalScrollRef
  const keepCurrentRef = useRef<HTMLButtonElement | null>(null)
  const useButtonRef = useRef<HTMLButtonElement | null>(null)

  usePreviewEffects({
    itemId: item.id,
    confirmingReplace,
    scrollRef,
    keepCurrentRef,
    useButtonRef,
    onCancelReplace,
  })

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-[var(--surface)]"
      data-testid="sample-library-preview"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--color-primary-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary-text)]">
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
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)] lg:hidden"
          data-testid="sample-library-back"
        >
          ← Back to library
        </button>
      </div>

      <div
        ref={scrollRef}
        tabIndex={0}
        role="region"
        aria-label={`Notice preview: ${item.title}`}
        className="min-h-0 flex-1 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)] sm:p-5"
        data-testid="sample-preview-scroll"
      >
        <pre className="whitespace-pre-wrap break-words rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas)] p-3.5 font-sans text-xs leading-relaxed text-[var(--text-primary)] sm:p-4 sm:text-sm">
          {item.rawText}
        </pre>
      </div>

      <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-3 sm:px-5">
        <PreviewFooter
          itemTitle={item.title}
          itemCategoryLabel={item.categoryLabel}
          confirmingReplace={props.confirmingReplace}
          keepCurrentRef={keepCurrentRef}
          useButtonRef={useButtonRef}
          onBack={props.onBack}
          onRequestUse={props.onRequestUse}
          onConfirmReplace={props.onConfirmReplace}
          onCancelReplace={props.onCancelReplace}
        />
      </div>
    </div>
  )
}
