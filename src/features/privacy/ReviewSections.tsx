'use client'

import React, { useState } from 'react'
import { Copy, Language } from './strings'
import { PhraseProblem } from './useReview'

export const secondaryButton =
  'min-h-11 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-40'

export function HideSelectionControl({
  copy,
  selection,
  onHide,
}: {
  copy: Copy
  selection: string
  onHide: () => PhraseProblem
}) {
  const [problem, setProblem] = useState<PhraseProblem>(null)
  return (
    <>
      <button
        type="button"
        className={secondaryButton}
        disabled={selection.length < 2}
        // Keep the text selection while moving focus to the button.
        onMouseDown={event => event.preventDefault()}
        onClick={() => setProblem(onHide())}
        data-testid="privacy-hide-selection"
      >
        {copy.hideSelection}
      </button>
      {problem && (
        <p
          role="status"
          className="basis-full text-xs font-semibold text-amber-800 dark:text-amber-300"
        >
          {problem === 'short' ? copy.phraseShort : copy.selectionCannotMask}
        </p>
      )}
    </>
  )
}

export function ManualMask({
  copy,
  phrases,
  onAdd,
  onRemove,
}: {
  copy: Copy
  phrases: readonly string[]
  onAdd: (phrase: string) => PhraseProblem
  onRemove: (phrase: string) => void
}) {
  const [value, setValue] = useState('')
  const [problem, setProblem] = useState<PhraseProblem>(null)
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const found = onAdd(value)
    setProblem(found)
    if (!found) setValue('')
  }
  return (
    <div className="space-y-2">
      <form onSubmit={submit} className="space-y-1.5">
        <label htmlFor="privacy-phrase" className="block text-xs font-semibold">
          {copy.phraseLabel}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="privacy-phrase"
            value={value}
            onChange={e => setValue(e.target.value)}
            aria-describedby="privacy-phrase-help"
            autoComplete="off"
            spellCheck={false}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-sm text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-indigo-500"
            data-testid="privacy-phrase-input"
          />
          <button type="submit" className={secondaryButton} data-testid="privacy-phrase-add">
            {copy.phraseAdd}
          </button>
        </div>
        <p id="privacy-phrase-help" className="text-[11px] text-[var(--text-secondary)]">
          {copy.phraseHelp}
        </p>
        <p role="status" className="text-xs font-semibold text-amber-800 dark:text-amber-300">
          {problem === 'short' && copy.phraseShort}
          {problem === 'missing' && copy.phraseMissing}
        </p>
      </form>
      {phrases.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold">{copy.yourMasks}</h3>
          <ul className="mt-1 space-y-1">
            {phrases.map(phrase => (
              <li key={phrase} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 break-words font-mono">{phrase}</span>
                <button
                  type="button"
                  onClick={() => onRemove(phrase)}
                  aria-label={copy.removeMask(phrase)}
                  className={secondaryButton}
                >
                  {copy.remove}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', hi: 'हिन्दी', bn: 'বাংলা' }

export function PayloadPreview({
  copy,
  text,
  hiddenCount,
  language,
}: {
  copy: Copy
  text: string
  hiddenCount: number
  language: Language
}) {
  return (
    <section aria-labelledby="privacy-preview-title" className="space-y-1.5">
      <h3 id="privacy-preview-title" className="text-sm font-bold">
        {copy.previewTitle}
      </h3>
      <p className="text-xs text-[var(--text-secondary)]">{copy.previewHelp}</p>
      <p className="text-xs font-semibold" role="status" data-testid="privacy-count">
        {copy.count(hiddenCount)} · {copy.responseLanguage}: {LANGUAGE_NAMES[language]}
      </p>
      <pre
        tabIndex={0}
        aria-labelledby="privacy-preview-title"
        data-testid="privacy-preview"
        className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-raised)] p-3 font-mono text-xs leading-6"
      >
        {text}
      </pre>
    </section>
  )
}
