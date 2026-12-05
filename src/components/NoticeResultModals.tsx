'use client'
import React from 'react'
import type { AnalysisResponse } from './NoticeModalsAndResults'
import { DraftReplyModal } from './DraftReplyModal'
import { ExportSummaryModal } from './ExportSummaryModal'
import { restoreDeep } from '@/features/privacy/restore'
import { redactOutbound, type PrivacyContext } from '@/features/privacy/outbound'

export function NoticeResultModals({
  analysis,
  display,
  reviewed,
  onMappingChange,
  language,
  isDraftModalOpen,
  isExportModalOpen,
  draftReplyText,
  onCloseDraftModal,
  onCloseExportModal,
  onDraftReplyTextChange,
}: {
  analysis: AnalysisResponse
  display: AnalysisResponse
  language: 'en' | 'hi' | 'bn'
  isDraftModalOpen: boolean
  isExportModalOpen: boolean
  draftReplyText: string
  onCloseDraftModal: () => void
  onCloseExportModal?: () => void
  onDraftReplyTextChange?: (next: string) => void
} & PrivacyContext) {
  return (
    <>
      <DraftReplyModal
        notice={analysis.notice}
        reviewed={reviewed}
        onMappingChange={onMappingChange}
        language={language}
        isOpen={isDraftModalOpen}
        onClose={onCloseDraftModal}
        onDraftGenerated={onDraftReplyTextChange}
      />
      {onCloseExportModal && (
        <ExportSummaryModal
          analysis={display}
          reviewed={reviewed}
          onMappingChange={onMappingChange}
          initialDraftText={
            reviewed ? restoreDeep(draftReplyText, reviewed.mapping) : draftReplyText
          }
          onDraftTextChange={(next, masked) => {
            if (masked !== undefined) {
              onDraftReplyTextChange?.(masked)
              return
            }
            const safe = redactOutbound(next, reviewed)
            if (onMappingChange?.(safe.mapping) !== false) onDraftReplyTextChange?.(safe.value)
          }}
          isOpen={isExportModalOpen}
          onClose={onCloseExportModal}
        />
      )}
    </>
  )
}
