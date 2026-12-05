'use client'

import type { SpeechProvider } from '@/services/tts/providerDisclosure'
import React from 'react'
import { ExtractedNotice } from '@/schemas/notice'
import { TotalsConsistencyResult } from '@/domain/totals'
import { EscalationResult } from '@/domain/escalation'
import { ReceiptSummary } from './ReceiptSummary'
import { EscalationCard } from './EscalationCard'
import { ExplanationTabs } from './ExplanationTabs'
import { StatutoryCitations, CitationItem } from './StatutoryCitations'
import { DraftReplyModal } from './DraftReplyModal'
import { ExportSummaryModal } from './ExportSummaryModal'
import { AnalysisStatusAlerts } from './AnalysisStatusAlerts'
import { OfficialSourceCheck } from '@/features/official-sources/OfficialSourceCheck'
import type { OfficialSourceKey } from '@/features/official-sources/catalogs'

function getOfficialSourceKey(analysis: AnalysisResponse): OfficialSourceKey | null {
  const { noticeType, rawNoticeSnippet } = analysis.notice
  if (noticeType === 'DRC_01A') return 'drc01a'
  if (noticeType === 'ASMT_10_SCRUTINY') return 'asmt10'
  if (noticeType === 'GSTR_3A_NON_FILER') return 'gstr3a'
  if (noticeType === 'DRC_01_DEMAND_FRAUD' || noticeType === 'DRC_01_DEMAND_NON_FRAUD') {
    if (rawNoticeSnippet && /\bDRC[-\s]?01A\b|142\(1A\)/i.test(rawNoticeSnippet)) return 'drc01a'
    return 'drc01'
  }
  return null
}

export interface AnalysisResponse {
  analysisId?: string
  sourceCheckToken?: string
  notice: ExtractedNotice
  totals: TotalsConsistencyResult
  escalation: EscalationResult
  citations: CitationItem[]
  explanations?: Record<string, string>
  orchestration?: {
    providerUsed: string
    modelName?: string
    latencyMs?: number
    discrepancyFlags: { message: string }[]
    grounding: { unverifiedCitations: string[] }
  }
  explanation: string
  deadline: {
    status?: 'explicit' | 'derived' | 'uncertain'
    formattedDate: string | null
    remainingDays: number | null
    isExpired: boolean
    message?: string
  }
}

function ActiveNoticeBanner({
  label,
  onEditNotice,
}: {
  label?: string
  onEditNotice?: () => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-2.5 text-xs shadow-xs">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
        <span className="font-semibold text-[var(--text-primary)]">
          {label || 'Analyzed Notice Result'}
        </span>
      </div>
      {onEditNotice && (
        <button
          type="button"
          onClick={onEditNotice}
          className="font-semibold text-[var(--color-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer"
          data-testid="edit-notice-btn"
        >
          <span>✏️ Edit notice</span>
        </button>
      )}
    </div>
  )
}

function NoticeSidebar({
  escalation,
  onOpenDraftModal,
  onOpenExportModal,
}: {
  escalation: EscalationResult
  onOpenDraftModal: () => void
  onOpenExportModal?: () => void
}) {
  return (
    <div className="lg:col-span-4 space-y-5">
      <div
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 shadow-xs space-y-3.5"
        data-testid="next-steps-card"
      >
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-primary)]">
            Next Step
          </span>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">What to do next</h3>
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Review the itemized discrepancies and prepare your formal response before filing on the
          GST portal.
        </p>
        <button
          type="button"
          onClick={onOpenDraftModal}
          className="w-full rounded-xl bg-[var(--primary-action)] hover:bg-[var(--primary-hover)] text-white font-bold text-xs px-4 py-3 shadow-md shadow-indigo-200/50 dark:shadow-indigo-950/60 transition-all active:scale-98 text-center"
          data-testid="open-draft-modal-btn"
        >
          Prepare a draft reply →
        </button>
        {onOpenExportModal && (
          <button
            type="button"
            onClick={onOpenExportModal}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] hover:border-[var(--border-strong)] text-[var(--text-primary)] font-semibold text-xs px-4 py-2.5 transition-all text-center"
            data-testid="open-export-modal-btn"
          >
            Export summary &amp; CA package →
          </button>
        )}
      </div>
      <EscalationCard escalation={escalation} />
    </div>
  )
}

interface NoticeModalsAndResultsProps {
  speechProvider: SpeechProvider
  analysis: AnalysisResponse | null
  noticeContextLabel?: string
  isDocumentExtraction?: boolean
  onEditNotice?: () => void
  language: 'en' | 'hi' | 'bn'
  loading: boolean
  isDraftModalOpen: boolean
  isExportModalOpen?: boolean
  draftReplyText?: string
  onLanguageChange: (l: 'en' | 'hi' | 'bn') => void
  onOpenDraftModal: () => void
  onCloseDraftModal: () => void
  onOpenExportModal?: () => void
  onCloseExportModal?: () => void
  onDraftReplyTextChange?: (next: string) => void
}

function getCitationIdentifiers(analysis: AnalysisResponse): string[] {
  return [
    ...analysis.notice.sectionsCited,
    ...analysis.notice.rulesCited,
    ...analysis.notice.formsCited,
  ]
}

function NoticeResultModals({
  analysis,
  isDraftModalOpen,
  isExportModalOpen,
  draftReplyText,
  onCloseDraftModal,
  onCloseExportModal,
  onDraftReplyTextChange,
}: {
  analysis: AnalysisResponse
  isDraftModalOpen: boolean
  isExportModalOpen: boolean
  draftReplyText: string
  onCloseDraftModal: () => void
  onCloseExportModal?: () => void
  onDraftReplyTextChange?: (next: string) => void
}) {
  return (
    <>
      <DraftReplyModal
        notice={analysis.notice}
        isOpen={isDraftModalOpen}
        onClose={onCloseDraftModal}
        onDraftGenerated={onDraftReplyTextChange}
      />
      {onCloseExportModal && (
        <ExportSummaryModal
          analysis={analysis}
          initialDraftText={draftReplyText}
          onDraftTextChange={onDraftReplyTextChange}
          isOpen={isExportModalOpen}
          onClose={onCloseExportModal}
        />
      )}
    </>
  )
}

export function NoticeModalsAndResults(props: NoticeModalsAndResultsProps) {
  const {
    speechProvider,
    analysis,
    noticeContextLabel,
    isDocumentExtraction = false,
    onEditNotice,
    language,
    loading,
    isDraftModalOpen,
    isExportModalOpen = false,
    draftReplyText = '',
    onLanguageChange,
    onOpenDraftModal,
    onCloseDraftModal,
    onOpenExportModal,
    onCloseExportModal,
    onDraftReplyTextChange,
  } = props
  if (!analysis) return null
  const sourceKey = getOfficialSourceKey(analysis)
  return (
    <>
      <div
        id="analysis-results-section"
        className="space-y-6 animate-fade-in scroll-mt-24"
        data-testid="analysis-results"
      >
        <AnalysisStatusAlerts
          analysis={analysis}
          language={language}
          isDocumentExtraction={isDocumentExtraction}
        />
        <ActiveNoticeBanner label={noticeContextLabel} onEditNotice={onEditNotice} />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            <ReceiptSummary
              notice={analysis.notice}
              totals={analysis.totals}
              deadline={analysis.deadline}
            />
            <ExplanationTabs
              speechProvider={speechProvider}
              initialExplanation={analysis.explanations?.[language] ?? analysis.explanation}
              onLanguageChange={onLanguageChange}
              currentLanguage={language}
              loading={loading}
            />
            <StatutoryCitations citations={analysis.citations} />
            {sourceKey && (
              <OfficialSourceCheck
                key={sourceKey}
                noticeKey={sourceKey}
                analysisId={analysis.analysisId}
                sourceCheckToken={analysis.sourceCheckToken}
                citationIdentifiers={getCitationIdentifiers(analysis)}
                language={language}
              />
            )}
          </div>
          <NoticeSidebar
            escalation={analysis.escalation}
            onOpenDraftModal={onOpenDraftModal}
            onOpenExportModal={onOpenExportModal}
          />
        </div>
      </div>
      <NoticeResultModals
        analysis={analysis}
        isDraftModalOpen={isDraftModalOpen}
        isExportModalOpen={isExportModalOpen}
        draftReplyText={draftReplyText}
        onCloseDraftModal={onCloseDraftModal}
        onCloseExportModal={onCloseExportModal}
        onDraftReplyTextChange={onDraftReplyTextChange}
      />
    </>
  )
}
