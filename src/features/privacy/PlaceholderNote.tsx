import React from 'react'
import { COPY, Language } from './strings'

export function PlaceholderNote({ language, issues }: { language: Language; issues: string[] }) {
  const copy = COPY[language]
  return (
    <div
      role="status"
      lang={language}
      data-testid="placeholder-note"
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-2.5 text-xs text-[var(--text-secondary)]"
    >
      <p>{copy.restored}</p>
      {issues.length > 0 && (
        <p className="mt-1 font-semibold text-amber-800 dark:text-amber-300">
          {copy.unresolved} <span className="font-mono">{issues.join(', ')}</span>
        </p>
      )}
    </div>
  )
}
