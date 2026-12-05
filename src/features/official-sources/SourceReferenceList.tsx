'use client'

import React from 'react'
import type { CheckedReference, SourceCheckStatus } from './serverVerify'
import { STATUS_UI_COPY, type UiLanguage } from './statusCopy'

const STATUS_BADGE_CLASSES: Record<SourceCheckStatus | 'checking', string> = {
  checking:
    'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300',
  reference_matched:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200',
  supporting_passage_found:
    'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800/60 dark:bg-teal-950/40 dark:text-teal-200',
  needs_review:
    'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200',
  partially_unavailable:
    'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200',
  unavailable:
    'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
}

export function SourceStatusPill({
  status,
  language,
}: {
  status: SourceCheckStatus | 'checking'
  language: UiLanguage
}) {
  const copy = STATUS_UI_COPY[language]
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE_CLASSES[status]}`}
      data-testid={`source-status-${status}`}
    >
      {copy.statusLabels[status]}
    </span>
  )
}

function formatDateUtc(iso: string | null): string | null {
  if (!iso) return null
  return iso.slice(0, 16).replace('T', ' ') + ' UTC'
}

export function SourceReferenceList({
  references,
  language,
}: {
  references: CheckedReference[]
  language: UiLanguage
}) {
  const copy = STATUS_UI_COPY[language]
  if (references.length === 0) return null

  return (
    <ul className="space-y-2" data-testid="checked-references-list">
      {references.map(ref => {
        const retrieved = formatDateUtc(ref.fetchedAt)
        const originLabel =
          ref.sourceType === 'live_olostep'
            ? copy.liveLabel
            : ref.sourceType === 'cached_olostep'
              ? copy.cachedLabel
              : copy.savedLabel
        return (
          <li
            key={ref.identifier}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3 text-xs"
          >
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-semibold text-[var(--text-primary)]">
                <span>
                  {ref.identifier}
                  <span className="ml-2 text-[10px] font-normal text-[var(--text-secondary)]">
                    ({copy.matchTypeLabels[ref.matchType]})
                  </span>
                </span>
                <SourceStatusPill status={ref.status} language={language} />
              </summary>
              <div className="mt-2.5 space-y-2 border-t border-[var(--border-subtle)] pt-2 text-[var(--text-secondary)]">
                {ref.officialTitle && (
                  <p className="font-medium text-[var(--text-primary)]">{ref.officialTitle}</p>
                )}
                {ref.excerpt && (
                  <blockquote className="break-words border-s-2 border-[var(--border-subtle)] ps-3 leading-relaxed">
                    {ref.excerpt}
                  </blockquote>
                )}
                {ref.amendmentNote && (
                  <p className="rounded-lg bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    {ref.amendmentNote}
                  </p>
                )}
                <p className="text-[11px]">
                  <strong>{copy.scopeLabel}:</strong> {ref.scope}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  {retrieved && (
                    <span>
                      {copy.retrievedLabel}: {retrieved} · {originLabel}
                    </span>
                  )}
                  {ref.officialUrl && (
                    <a
                      href={ref.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[var(--color-primary)] underline underline-offset-2 dark:text-[var(--accent)]"
                    >
                      {copy.openOfficialLink}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  )}
                </div>
              </div>
            </details>
          </li>
        )
      })}
    </ul>
  )
}
