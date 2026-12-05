'use client'

import React from 'react'
import type { AnalysisResponse } from './NoticeModalsAndResults'
import {
  STATUS_UI_COPY,
  type StatusUiStrings,
  type UiLanguage,
} from '@/features/official-sources/statusCopy'

function MaterialIssuesBanner({
  copy,
  isUncertainDeadline,
  discrepancyFlags,
  unverifiedCitations,
  showTranscriptNote,
}: {
  copy: StatusUiStrings
  isUncertainDeadline: boolean
  discrepancyFlags: { message: string }[]
  unverifiedCitations: string[]
  showTranscriptNote: boolean
}) {
  if (
    !isUncertainDeadline &&
    discrepancyFlags.length === 0 &&
    unverifiedCitations.length === 0 &&
    !showTranscriptNote
  )
    return null
  return (
    <div
      className="rounded-xl border border-amber-300/80 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-100 space-y-1.5"
      role="status"
      data-testid="material-issues-banner"
    >
      {isUncertainDeadline && <p className="font-medium">{copy.uncertainDeadline}</p>}
      {discrepancyFlags.map((flag, idx) => (
        <p key={idx} className="font-medium">
          {flag.message}
        </p>
      ))}
      {unverifiedCitations.map((citation, idx) => (
        <p key={idx} className="font-medium">
          {copy.unverifiedReference}: {citation}
        </p>
      ))}
      {showTranscriptNote && <p className="text-[11px] opacity-90">{copy.transcriptGuidance}</p>}
    </div>
  )
}

function AnalysisDetailsBox({
  copy,
  orchestration,
}: {
  copy: StatusUiStrings
  orchestration?: AnalysisResponse['orchestration']
}) {
  const providerUsed = orchestration?.providerUsed
  const isRulesOnly = !providerUsed || providerUsed.toUpperCase() === 'RULES'

  return (
    <details
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-3.5 py-2 text-xs text-[var(--text-secondary)]"
      data-testid="analysis-details"
    >
      <summary className="cursor-pointer select-none font-medium text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">
        {copy.analysisDetails}
      </summary>
      <dl className="mt-2 grid grid-cols-1 gap-1.5 border-t border-[var(--border-subtle)] pt-2 sm:grid-cols-3">
        <div>
          <dt className="text-[10px] uppercase tracking-wider opacity-75">
            {copy.processingMethod}
          </dt>
          <dd className="font-medium text-[var(--text-primary)]">
            {isRulesOnly ? copy.rulesOnly : copy.aiAssisted}
          </dd>
        </div>
        {providerUsed && (
          <div>
            <dt className="text-[10px] uppercase tracking-wider opacity-75">{copy.modelLabel}</dt>
            <dd className="font-mono text-[11px] text-[var(--text-primary)]">
              {providerUsed}
              {orchestration?.modelName ? ` (${orchestration.modelName})` : ''}
            </dd>
          </div>
        )}
        {typeof orchestration?.latencyMs === 'number' && (
          <div>
            <dt className="text-[10px] uppercase tracking-wider opacity-75">{copy.latencyLabel}</dt>
            <dd className="tabular-nums text-[var(--text-primary)]">
              {orchestration.latencyMs} ms
            </dd>
          </div>
        )}
      </dl>
    </details>
  )
}

export function AnalysisStatusAlerts({
  analysis,
  language,
  isDocumentExtraction = false,
}: {
  analysis: AnalysisResponse
  language: UiLanguage
  isDocumentExtraction?: boolean
}) {
  const copy = STATUS_UI_COPY[language]
  const discrepancyFlags = analysis.orchestration?.discrepancyFlags ?? []
  const isUncertainDeadline =
    analysis.deadline.status === 'uncertain' ||
    !analysis.deadline.formattedDate ||
    analysis.deadline.remainingDays === null
  const showTranscriptNote =
    isDocumentExtraction || discrepancyFlags.some(f => /truncat|page|ocr|scan/i.test(f.message))

  return (
    <div className="space-y-2.5" data-testid="analysis-status-section">
      <MaterialIssuesBanner
        copy={copy}
        isUncertainDeadline={isUncertainDeadline}
        discrepancyFlags={discrepancyFlags}
        unverifiedCitations={analysis.orchestration?.grounding.unverifiedCitations ?? []}
        showTranscriptNote={showTranscriptNote}
      />
      <AnalysisDetailsBox copy={copy} orchestration={analysis.orchestration} />
    </div>
  )
}
