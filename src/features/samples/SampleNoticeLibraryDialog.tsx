'use client'

import React, { useEffect, useRef, useState } from 'react'
import { useDialogFocus } from '@/components/useDialogFocus'
import { SampleLibraryWorkspace } from './SampleLibraryWorkspace'
import type { SampleCatalogueItem, SampleCatalogueResponse } from './types'

interface SampleNoticeLibraryDialogProps {
  isOpen: boolean
  libraryTotal: number
  hasExistingInput: boolean
  workVersion?: symbol
  onClose: () => void
  onUseNotice: (item: SampleCatalogueItem) => void
}

function useSampleCatalogue(isOpen: boolean) {
  const [catalogue, setCatalogue] = useState<SampleCatalogueResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    if (!isOpen || catalogue) return
    let active = true
    fetch('/api/samples')
      .then(res => {
        if (!res.ok) throw new Error('Failed to load sample notices.')
        return res.json() as Promise<SampleCatalogueResponse>
      })
      .then(data => {
        if (active) {
          setCatalogue(data)
          setError(null)
        }
      })
      .catch(() => {
        if (active) setError('Unable to load the sample notice library. Please try again.')
      })
    return () => {
      active = false
    }
  }, [isOpen, catalogue, reloadTick])

  const retry = () => {
    setError(null)
    setReloadTick(t => t + 1)
  }

  return { catalogue, loading: isOpen && !catalogue && !error, error, retry }
}

function LibraryHeader({ totalCount, onClose }: { totalCount: number; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-3.5 sm:px-6">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="sample-library-title"
            className="text-base font-bold text-[var(--text-primary)] sm:text-lg"
          >
            Sample Notice Library
          </h2>
          <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--color-primary-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary-text)]">
            Synthetic data
          </span>
        </div>
        <p
          id="sample-library-subtitle"
          className="mt-0.5 text-xs text-[var(--text-secondary)] sm:text-sm"
        >
          Explore {totalCount} synthetic GST notices and see how NoticeSaathi analyses them.
        </p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close sample notice library"
        className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)]"
        data-testid="sample-library-close"
      >
        Close
      </button>
    </div>
  )
}

function LibraryStatusView({
  loading,
  error,
  totalCount,
  onRetry,
}: {
  loading: boolean
  error: string | null
  totalCount: number
  onRetry: () => void
}) {
  if (loading) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center"
        role="status"
      >
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Loading {totalCount} synthetic notices...
        </p>
        <p className="text-xs text-[var(--text-secondary)]">
          Preparing searchable notice catalogue.
        </p>
      </div>
    )
  }
  if (error) {
    return (
      <div
        className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
        role="alert"
        data-testid="sample-library-error"
      >
        <p className="max-w-md text-sm font-medium text-[var(--color-danger)]">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-[var(--primary-action)] px-4 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)]"
          data-testid="sample-library-retry"
        >
          Retry
        </button>
      </div>
    )
  }
  return null
}

export function SampleNoticeLibraryDialog({
  isOpen,
  libraryTotal,
  hasExistingInput,
  workVersion,
  onClose,
  onUseNotice,
}: SampleNoticeLibraryDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const { catalogue, loading, error, retry } = useSampleCatalogue(isOpen)

  useDialogFocus(isOpen, onClose, dialogRef)
  useEffect(() => {
    if (!isOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [isOpen])

  if (!isOpen) return null
  const totalCount = catalogue?.total ?? libraryTotal

  return (
    <div
      className="fixed inset-0 z-50 !m-0 flex items-end justify-center bg-black/50 backdrop-blur-[1px] sm:items-center sm:p-4"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
      data-testid="sample-library-backdrop"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sample-library-title"
        aria-describedby="sample-library-subtitle"
        className="flex h-dvh w-full flex-col overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] shadow-2xl sm:h-[min(86vh,760px)] sm:max-w-5xl sm:rounded-2xl"
        data-testid="sample-library-dialog"
      >
        <LibraryHeader totalCount={totalCount} onClose={onClose} />
        {!catalogue ? (
          <LibraryStatusView
            loading={loading}
            error={error}
            totalCount={totalCount}
            onRetry={retry}
          />
        ) : (
          <SampleLibraryWorkspace
            catalogue={catalogue}
            hasExistingInput={hasExistingInput}
            workVersion={workVersion}
            onUseNotice={onUseNotice}
          />
        )}
      </div>
    </div>
  )
}
