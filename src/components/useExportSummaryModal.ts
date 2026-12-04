'use client'

import { useMemo, useState } from 'react'
import {
  buildDefaultEditableDraft,
  buildDocumentChecklist,
  buildExportSummaryData,
  buildQuestionsForCa,
  ChecklistItem,
  createInitialPersonalDetails,
  ExportAnalysisInput,
  ExportSummaryData,
  PersonalDetailsReview,
} from '@/domain/exportSummary'
import { formatExportAsMarkdown } from '@/domain/exportFormatters'
import { ExtractedNotice } from '@/schemas/notice'

function buildReviewedNotice(
  notice: ExtractedNotice,
  details: PersonalDetailsReview
): ExtractedNotice {
  return {
    ...notice,
    taxpayerTradeName: details.taxpayerTradeName.trim() || null,
    taxpayerGstin: details.taxpayerGstin.trim() || null,
    noticeReferenceNumber: details.noticeReferenceNumber.trim() || null,
    issuingAuthority: details.issuingAuthority.trim() || null,
    noticeDate: details.noticeDate.trim() || null,
    serviceDate: details.serviceDate.trim() || null,
    taxPeriod: details.taxPeriod.trim() || null,
  }
}

function useExportActions(params: {
  notice: ExtractedNotice
  personalDetails: PersonalDetailsReview
  hasReviewed: boolean
  summary: ExportSummaryData
  onDraftReady: (text: string) => void
}) {
  const [draftLoading, setDraftLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const handleGenerateStructuredDraft = async () => {
    setError('')
    setDraftLoading(true)
    try {
      const reviewedNotice = buildReviewedNotice(params.notice, params.personalDetails)
      const res = await fetch('/api/draft-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notice: reviewedNotice }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) throw new Error('Draft generation failed')
      params.onDraftReady(data.draft.fullReplyText)
    } catch {
      setError('Could not refresh draft from server; you can continue editing the draft below.')
    } finally {
      setDraftLoading(false)
    }
  }

  const handleCopy = async () => {
    if (!params.hasReviewed) return
    setError('')
    try {
      await navigator.clipboard.writeText(formatExportAsMarkdown(params.summary))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copy failed. Download the file or copy text directly.')
    }
  }

  return {
    draftLoading,
    error,
    setError,
    copied,
    setCopied,
    handleGenerateStructuredDraft,
    handleCopy,
  }
}

export function useExportSummaryController(
  analysis: ExportAnalysisInput,
  _isOpen: boolean,
  initialDraftText?: string,
  onDraftTextChange?: (next: string) => void
) {
  const [personalDetails, setPersonalDetails] = useState<PersonalDetailsReview>(() =>
    createInitialPersonalDetails(analysis.notice)
  )
  const [hasReviewed, setHasReviewed] = useState(false)
  const [checklist, setChecklist] = useState<ChecklistItem[]>(() =>
    buildDocumentChecklist(analysis.notice, analysis.escalation)
  )
  const [questions, setQuestions] = useState<string[]>(() =>
    buildQuestionsForCa(analysis, analysis.deadline.status ?? 'uncertain')
  )
  const [editedDraft, setEditedDraft] = useState<string | null>(null)

  const defaultDraft = useMemo(
    () => buildDefaultEditableDraft(analysis.notice, personalDetails, checklist),
    [analysis.notice, personalDetails, checklist]
  )
  const draftText = editedDraft ?? (initialDraftText || defaultDraft)

  const summary = useMemo(
    () =>
      buildExportSummaryData({
        analysis,
        personalDetails,
        checklist,
        questionsForCa: questions,
        draftReplyText: draftText,
      }),
    [analysis, personalDetails, checklist, questions, draftText]
  )

  const updateDraft = (next: string) => {
    setEditedDraft(next)
    onDraftTextChange?.(next)
  }

  const actions = useExportActions({
    notice: analysis.notice,
    personalDetails,
    hasReviewed,
    summary,
    onDraftReady: updateDraft,
  })

  return {
    personalDetails,
    setPersonalDetails,
    hasReviewed,
    setHasReviewed,
    checklist,
    setChecklist,
    questions,
    setQuestions,
    draftText,
    updateDraft,
    summary,
    ...actions,
  }
}
