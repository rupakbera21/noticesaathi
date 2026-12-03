'use client'

import React from 'react'

export interface ExcerptInfo {
  label: string
  lines: string
  before: string
  highlight: string
  after: string
}

export function getNoticeExcerpt(
  notice: { amountSources?: Record<string, { phrase: string; status: string }> | undefined },
  type: 'tax' | 'interest'
): ExcerptInfo | null {
  const field = notice.amountSources?.[type + 'Demand']
  return field?.status === 'stated'
    ? {
        label: 'Submitted text',
        lines: 'Matched phrase',
        before: '',
        highlight: field.phrase,
        after: '',
      }
    : null
}

export function SourceExcerptView({ excerpt, id }: { excerpt: ExcerptInfo; id: string }) {
  return (
    <div
      id={id}
      role="region"
      aria-label={`${excerpt.label} excerpt`}
      className="my-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)] dark:border-indigo-900/60 dark:bg-indigo-950/40"
    >
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400 font-sans">
        <span>Submitted notice excerpt</span>
        <span className="font-normal text-slate-500 dark:text-slate-400">{excerpt.lines}</span>
      </div>
      <p className="select-text whitespace-pre-wrap font-mono">
        {excerpt.before}
        <mark className="rounded bg-violet-200 px-1 py-0.5 font-bold text-violet-950 dark:bg-violet-900/80 dark:text-violet-100">
          {excerpt.highlight}
        </mark>
        {excerpt.after}
      </p>
    </div>
  )
}
