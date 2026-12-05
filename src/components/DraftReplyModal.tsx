'use client'

import React, { useRef, useState } from 'react'
import { ExtractedNotice, DraftReply } from '@/schemas/notice'
import { useDialogFocus } from './useDialogFocus'
import { useMaskedDraft } from './useMaskedDraft'
import { PrivacyReviewDialog } from '@/features/privacy/PrivacyReviewDialog'
import { NO_CHOICES } from '@/features/privacy/mask'
import type { PrivacyContext } from '@/features/privacy/outbound'
import type { Language } from '@/features/privacy/strings'
import type { ReviewChoices } from '@/features/privacy/types'

interface DraftReplyModalProps extends PrivacyContext {
  language?: Language
  notice: ExtractedNotice
  isOpen: boolean
  onClose: () => void
  onDraftGenerated?: (fullReplyText: string) => void
}

function DraftReplyEditor({
  userNotes,
  setUserNotes,
  onGenerate,
  loading,
}: {
  userNotes: string
  setUserNotes: (v: string) => void
  onGenerate: () => void
  loading: boolean
}) {
  return (
    <div className="space-y-4">
      <div>
        <label
          htmlFor="draft-facts"
          className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-gray-300"
        >
          Confirmed taxpayer facts (optional)
        </label>
        <textarea
          id="draft-facts"
          maxLength={2000}
          className="mt-2 w-full rounded-lg border bg-slate-50 border-slate-300 p-3 text-xs text-slate-900 placeholder-slate-400 focus:bg-white dark:focus:bg-[#15152a] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-black/40 dark:text-white dark:border-[#252542]"
          rows={4}
          placeholder="Include only facts you can confirm."
          value={userNotes}
          onChange={e => setUserNotes(e.target.value)}
          data-testid="user-notes-input"
        />
      </div>
      <button
        onClick={onGenerate}
        disabled={loading}
        className="w-full rounded-xl bg-[#3733C8] hover:bg-[#2B28A8] text-white shadow-md shadow-indigo-100 dark:bg-gradient-to-r dark:from-[#3521C1] dark:via-[#4338CA] dark:to-[#585EF8] dark:shadow-indigo-950/50 py-3 text-xs font-bold uppercase tracking-wider transition-transform active:scale-98 disabled:opacity-50"
        data-testid="generate-draft-btn"
      >
        {loading ? 'Drafting Grounded Legal Reply...' : 'Generate Legal Draft Reply'}
      </button>
    </div>
  )
}

function DraftReplyViewer({
  draft,
  onCopy,
  copied,
}: {
  draft: DraftReply
  onCopy: () => void
  copied: boolean
}) {
  function handleDownload() {
    const blob = new Blob([draft.fullReplyText], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `GST_Reply_Draft_${new Date().toISOString().slice(0, 10)}.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:border-amber-900/60 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200">
        <span className="font-bold">Review guidance:</span> Check all dates, invoice numbers, and
        facts carefully. Attach supporting reconciliation statements, and seek formal review by a
        Chartered Accountant where flagged before submitting to the GST portal.
      </div>
      {draft.caEscalationWarning && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-500/80 dark:bg-red-950/40 dark:text-red-200">
          ⚠️ {draft.caEscalationWarning}
        </div>
      )}
      <div
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 font-mono text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap max-h-[50vh] overflow-y-auto"
        data-testid="draft-reply-text"
      >
        {draft.fullReplyText}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={handleDownload}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
        >
          Download .txt
        </button>
        <button
          type="button"
          onClick={onCopy}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition-colors"
          data-testid="copy-reply-btn"
          aria-live="polite"
        >
          {copied ? '✓ Copied to Clipboard!' : 'Copy Reply to Clipboard'}
        </button>
      </div>
    </div>
  )
}

function DraftModalHeader({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="flex items-center justify-between border-b pb-4"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white">
          Formal GST Portal Reply Drafter
        </h3>
        <p className="text-xs text-slate-600 dark:text-gray-400">
          Review the notice and confirm your facts before filing.
        </p>
      </div>
      <button
        onClick={onClose}
        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white"
        data-testid="close-modal-btn"
      >
        ✕
      </button>
    </div>
  )
}

function useDraftCopy(draft: DraftReply | null, setError: (value: string) => void) {
  const [copied, setCopied] = useState(false)
  async function handleCopy() {
    if (!draft) return
    setCopied(false)
    setError('')
    try {
      await navigator.clipboard.writeText(draft.fullReplyText)
    } catch {
      setError('Copy failed. Select and copy the draft text instead.')
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return { copied, handleCopy }
}
function DraftModalFooter({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="flex justify-end gap-3 border-t pt-4"
      style={{ borderColor: 'var(--color-border)' }}
    >
      <button
        onClick={onClose}
        className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-gray-300 dark:hover:bg-white/10"
      >
        Close
      </button>
    </div>
  )
}

export function DraftReplyModal({
  notice,
  isOpen,
  onClose,
  onDraftGenerated,
  reviewed,
  onMappingChange,
  language = 'en',
}: DraftReplyModalProps) {
  const [userNotes, setUserNotes] = useState('')
  const dialog = useRef<HTMLDivElement>(null)
  const [reviewNotes, setReviewNotes] = useState(false)
  const [noteChoices, setNoteChoices] = useState<ReviewChoices>(NO_CHOICES)
  const { loading, draft, error, setError, generate } = useMaskedDraft(
    notice,
    { reviewed, onMappingChange },
    onDraftGenerated
  )
  const handleGenerateDraft = () => {
    if (!userNotes.trim()) return void generate()
    setNoteChoices({
      revealed: reviewed?.revealed ?? new Set(),
      phrases: [...(reviewed?.mapping.values() ?? [])],
    })
    setReviewNotes(true)
  }
  const { copied, handleCopy } = useDraftCopy(draft, setError)

  useDialogFocus(isOpen && !reviewNotes, onClose, dialog)
  if (!isOpen) return null
  if (reviewNotes)
    return (
      <PrivacyReviewDialog
        source={userNotes}
        language={language}
        purpose="notes"
        reservedTokens={[...(reviewed?.mapping.keys() ?? [])]}
        choices={noteChoices}
        onChoices={setNoteChoices}
        onCancel={() => setReviewNotes(false)}
        onConfirm={notes => {
          setReviewNotes(false)
          void generate(notes)
        }}
      />
    )

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label="Formal GST Reply Generator"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md bg-black/75"
      data-testid="draft-reply-modal"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border p-6 shadow-2xl bg-white border-slate-200 dark:bg-[#0F0F1E] dark:border-[#252542]">
        {error && <p role="alert">{error}</p>}
        <DraftModalHeader onClose={onClose} />
        <div className="flex-1 overflow-y-auto py-4">
          {!draft ? (
            <DraftReplyEditor
              userNotes={userNotes}
              setUserNotes={setUserNotes}
              onGenerate={handleGenerateDraft}
              loading={loading}
            />
          ) : (
            <DraftReplyViewer draft={draft} onCopy={handleCopy} copied={copied} />
          )}
        </div>
        <DraftModalFooter onClose={onClose} />
      </div>
    </div>
  )
}
