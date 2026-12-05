import React from 'react'
import { COPY, Language } from './strings'

export function NotesPreview({
  language,
  text,
  tooLong,
}: {
  language: Language
  text: string
  tooLong: boolean
}) {
  const copy = COPY[language]
  if (!text) return null
  return (
    <div lang={language} className="space-y-1">
      <p className="text-xs font-semibold text-[var(--text-primary)]">{copy.notesPreview}</p>
      <pre
        data-testid="notes-preview"
        className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--surface-raised)] p-3 font-mono text-xs text-[var(--text-primary)]"
      >
        {text}
      </pre>
      {tooLong && (
        <p role="alert" className="text-xs font-semibold text-red-800 dark:text-red-300">
          {copy.notesTooLong}
        </p>
      )}
    </div>
  )
}

export function DraftWarnings({
  language,
  unresolved,
  omitted,
}: {
  language: Language
  unresolved: string[]
  omitted: string[]
}) {
  const copy = COPY[language]
  const rows = [
    { label: copy.unresolved, items: unresolved },
    { label: copy.omitted, items: omitted },
  ].filter(row => row.items.length > 0)
  if (rows.length === 0) return null
  return (
    <div
      role="status"
      lang={language}
      data-testid="draft-placeholder-warning"
      className="rounded-xl border border-amber-400 bg-[#fffbeb] p-3 text-xs text-[#451a03] dark:border-amber-700 dark:bg-[#451a03] dark:text-[#fef3c7]"
    >
      {rows.map(row => (
        <p key={row.label}>
          {row.label} <span className="font-mono">{row.items.join(', ')}</span>
        </p>
      ))}
    </div>
  )
}
