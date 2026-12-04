'use client'

import React, { useState } from 'react'
import type { ChecklistItem, ExportSummaryData } from '@/domain/exportSummary'

function SummaryAmountsAndDeadline({ summary }: { summary: ExportSummaryData }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3.5 text-xs space-y-2"
        data-testid="export-amounts-section"
      >
        <h4 className="font-bold uppercase tracking-wider text-[var(--color-primary)]">
          Notice Details &amp; Stated Amounts
        </h4>
        <p className="text-[var(--text-secondary)]">
          {summary.noticeDetails.noticeTypeDescription} · {summary.noticeDetails.fraudStatusLabel}
        </p>
        <div className="space-y-1 font-mono">
          {summary.statedAmounts.rows.map(row => (
            <div key={row.label} className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">{row.label}</span>
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                {row.formatted}
              </span>
            </div>
          ))}
        </div>
        <p className="text-[11px] font-medium text-[var(--text-secondary)]">
          {summary.statedAmounts.totalsNote}
        </p>
        {summary.statedAmounts.uncertainties.map((note, idx) => (
          <p key={idx} className="text-[11px] text-amber-800 dark:text-amber-300">
            • {note}
          </p>
        ))}
      </div>

      <div
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3.5 text-xs space-y-2"
        data-testid="export-deadline-section"
      >
        <h4 className="font-bold uppercase tracking-wider text-[var(--color-primary)]">
          Deadline &amp; Uncertainties
        </h4>
        <p className="font-semibold text-[var(--text-primary)]">{summary.deadline.summaryLabel}</p>
        <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
          {summary.deadline.uncertainties.length > 0 ? (
            summary.deadline.uncertainties.map((u, idx) => <li key={idx}>• {u}</li>)
          ) : (
            <li>• Explicit deadline stated on notice; confirm against GST portal ARN.</li>
          )}
        </ul>
      </div>
    </div>
  )
}

function SummaryCitationsBlock({ summary }: { summary: ExportSummaryData }) {
  const { sectionsCited, rulesCited, formsCited, references, unverifiedCitations } =
    summary.citations
  return (
    <div
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3.5 text-xs space-y-2"
      data-testid="export-citations-section"
    >
      <h4 className="font-bold uppercase tracking-wider text-[var(--color-primary)]">
        Statutory Citations
      </h4>
      <p className="text-[var(--text-secondary)]">
        Sections: {sectionsCited.join(', ') || 'None'} | Rules: {rulesCited.join(', ') || 'None'} |
        Forms: {formsCited.join(', ') || 'None'}
      </p>
      {references.length > 0 && (
        <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
          {references.map(ref => (
            <li key={ref.id}>
              • <strong>{ref.identifier}</strong> — {ref.title} ({ref.authority})
            </li>
          ))}
        </ul>
      )}
      {unverifiedCitations.length > 0 && (
        <p className="text-[11px] text-amber-800 dark:text-amber-300">
          Unverified references (verify on CBIC portal): {unverifiedCitations.join(', ')}
        </p>
      )}
    </div>
  )
}

function ChecklistBlock({
  checklist,
  onToggle,
  onAddItem,
}: {
  checklist: ChecklistItem[]
  onToggle: (id: string) => void
  onAddItem: (label: string) => void
}) {
  const [newDoc, setNewDoc] = useState('')
  const submit = () => {
    if (!newDoc.trim()) return
    onAddItem(newDoc.trim())
    setNewDoc('')
  }
  return (
    <div
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3.5 text-xs space-y-2.5"
      data-testid="export-checklist-section"
    >
      <h4 className="font-bold uppercase tracking-wider text-[var(--color-primary)]">
        Document Checklist
      </h4>
      <ul className="space-y-1.5">
        {checklist.map(item => (
          <li key={item.id}>
            <label className="flex items-start gap-2 cursor-pointer text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={() => onToggle(item.id)}
                className="mt-0.5"
              />
              <span>
                {item.label}{' '}
                <span className="text-[10px] text-[var(--text-secondary)]">({item.source})</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input
          type="text"
          value={newDoc}
          onChange={e => setNewDoc(e.target.value)}
          placeholder="Add another document to checklist..."
          className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          data-testid="add-checklist-input"
        />
        <button
          type="button"
          onClick={submit}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          data-testid="add-checklist-item-btn"
        >
          Add
        </button>
      </div>
    </div>
  )
}

function CaQuestionsBlock({
  questions,
  onAddQuestion,
}: {
  questions: string[]
  onAddQuestion: (question: string) => void
}) {
  const [newQuestion, setNewQuestion] = useState('')
  const submit = () => {
    if (!newQuestion.trim()) return
    onAddQuestion(newQuestion.trim())
    setNewQuestion('')
  }
  return (
    <div
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3.5 text-xs space-y-2.5"
      data-testid="export-ca-questions-section"
    >
      <h4 className="font-bold uppercase tracking-wider text-[var(--color-primary)]">
        Questions for Your Chartered Accountant (CA)
      </h4>
      <ol className="list-decimal pl-4 space-y-1 text-[var(--text-primary)]">
        {questions.map((q, idx) => (
          <li key={idx}>{q}</li>
        ))}
      </ol>
      <div className="flex gap-2">
        <input
          type="text"
          value={newQuestion}
          onChange={e => setNewQuestion(e.target.value)}
          placeholder="Add a question for your CA..."
          className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
          data-testid="add-ca-question-input"
        />
        <button
          type="button"
          onClick={submit}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          data-testid="add-ca-question-btn"
        >
          Add
        </button>
      </div>
    </div>
  )
}

export function ExportSummarySections({
  summary,
  checklist,
  questions,
  draftText,
  draftLoading,
  onToggleChecklist,
  onAddChecklistItem,
  onAddQuestion,
  onDraftChange,
  onGenerateStructuredDraft,
}: {
  summary: ExportSummaryData
  checklist: ChecklistItem[]
  questions: string[]
  draftText: string
  draftLoading: boolean
  onToggleChecklist: (id: string) => void
  onAddChecklistItem: (label: string) => void
  onAddQuestion: (question: string) => void
  onDraftChange: (value: string) => void
  onGenerateStructuredDraft: () => void
}) {
  return (
    <div className="space-y-4">
      <SummaryAmountsAndDeadline summary={summary} />
      <SummaryCitationsBlock summary={summary} />
      <ChecklistBlock
        checklist={checklist}
        onToggle={onToggleChecklist}
        onAddItem={onAddChecklistItem}
      />
      <CaQuestionsBlock questions={questions} onAddQuestion={onAddQuestion} />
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
        <textarea
          id="export-draft-reply-textarea"
          rows={7}
          value={draftText}
          onChange={e => onDraftChange(e.target.value)}
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] p-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--primary-action)] focus:outline-none"
          data-testid="export-draft-reply-textarea"
        />
      </div>
    </div>
  )
}
