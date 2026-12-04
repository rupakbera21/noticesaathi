'use client'

import React from 'react'

export function EditableDraftBlock({
  draftText,
  draftLoading,
  hasNewerExternalDraft,
  onAcceptExternalDraft,
  onDraftChange,
  onGenerateStructuredDraft,
}: {
  draftText: string
  draftLoading: boolean
  hasNewerExternalDraft: boolean
  onAcceptExternalDraft?: () => void
  onDraftChange: (value: string) => void
  onGenerateStructuredDraft: () => void
}) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3.5 text-xs space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="export-draft-reply-textarea"
          className="font-bold uppercase tracking-wider text-[var(--color-primary)]"
        >
          Editable Draft Reply
        </label>
        <button
          type="button"
          onClick={onGenerateStructuredDraft}
          disabled={draftLoading}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50"
          data-testid="export-generate-draft-btn"
        >
          {draftLoading ? 'Drafting...' : 'Refresh Structured Draft'}
        </button>
      </div>
      {hasNewerExternalDraft && onAcceptExternalDraft && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200"
          data-testid="newer-external-draft-banner"
        >
          <span>
            A newer draft reply was generated in the Reply Drafter. Your manual edits are currently
            kept.
          </span>
          <button
            type="button"
            onClick={onAcceptExternalDraft}
            className="font-bold underline"
            data-testid="load-newer-draft-btn"
          >
            Load newer generated draft
          </button>
        </div>
      )}
      <textarea
        id="export-draft-reply-textarea"
        rows={7}
        value={draftText}
        onChange={e => onDraftChange(e.target.value)}
        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--primary-action)] focus:outline-none"
        data-testid="export-draft-reply-textarea"
      />
    </div>
  )
}
