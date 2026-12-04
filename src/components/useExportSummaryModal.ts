'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildDefaultEditableDraft,
  buildDocumentChecklist,
  buildExportSummaryData,
  buildQuestionsForCa,
  ChecklistItem,
  createInitialPersonalDetails,
  DeadlineSnapshot,
  ExportAnalysisInput,
  ExportSummaryData,
  PersonalDetailsReview,
  resolveReviewedDeadline,
} from '@/domain/exportSummary'
import { formatExportAsMarkdown } from '@/domain/exportFormatters'
import { ExtractedNotice } from '@/schemas/notice'

function buildReviewedNotice(
  notice: ExtractedNotice,
  details: PersonalDetailsReview,
  originalDeadline: DeadlineSnapshot
): ExtractedNotice {
  const resolved = resolveReviewedDeadline(notice, details, originalDeadline)
  return {
    ...notice,
    taxpayerTradeName: details.taxpayerTradeName.trim() || null,
    taxpayerGstin: details.taxpayerGstin.trim() || null,
    noticeReferenceNumber: details.noticeReferenceNumber.trim() || null,
    issuingAuthority: details.issuingAuthority.trim() || null,
    noticeDate: details.noticeDate.trim() || null,
    serviceDate: details.serviceDate.trim() || null,
    taxPeriod: details.taxPeriod.trim() || null,
    resolvedDeadline: {
      status: resolved.status,
      date: resolved.formattedDate ?? null,
    },
  }
}

function personalDetailsMatch(a: PersonalDetailsReview, b: PersonalDetailsReview): boolean {
  return (
    a.taxpayerTradeName === b.taxpayerTradeName &&
    a.taxpayerGstin === b.taxpayerGstin &&
    a.noticeReferenceNumber === b.noticeReferenceNumber &&
    a.issuingAuthority === b.issuingAuthority &&
    a.noticeDate === b.noticeDate &&
    a.serviceDate === b.serviceDate &&
    a.taxPeriod === b.taxPeriod
  )
}

function useExportActions(params: {
  notice: ExtractedNotice
  originalDeadline: DeadlineSnapshot
  personalDetails: PersonalDetailsReview
  hasReviewed: boolean
  summary: ExportSummaryData
  onDraftReady: (text: string) => void
}) {
  const [draftLoading, setDraftLoading] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const requestRef = useRef<AbortController | null>(null)
  const detailsRef = useRef(params.personalDetails)

  useEffect(() => {
    detailsRef.current = params.personalDetails
  }, [params.personalDetails])

  useEffect(() => () => requestRef.current?.abort(), [])

  const handleGenerateStructuredDraft = async () => {
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    const snapshot = params.personalDetails
    setError('')
    setDraftLoading(true)
    try {
      const reviewedNotice = buildReviewedNotice(params.notice, snapshot, params.originalDeadline)
      const res = await fetch('/api/draft-reply', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notice: reviewedNotice }),
      })
      const data = await res.json()
      if (controller.signal.aborted) return
      if (!res.ok || !data.success) throw new Error('Draft generation failed')
      if (!personalDetailsMatch(detailsRef.current, snapshot)) {
        setError(
          'Personal details changed while drafting. Click Refresh Structured Draft to regenerate.'
        )
        return
      }
      params.onDraftReady(data.draft.fullReplyText)
    } catch {
      if (!controller.signal.aborted) {
        setError('Could not refresh draft from server; you can continue editing the draft below.')
      }
    } finally {
      if (!controller.signal.aborted) setDraftLoading(false)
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
  const hasNewerExternalDraft = Boolean(
    editedDraft !== null && initialDraftText && initialDraftText !== editedDraft
  )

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

  const acceptExternalDraft = () => {
    setEditedDraft(null)
  }

  const actions = useExportActions({
    notice: analysis.notice,
    originalDeadline: analysis.deadline,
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
    hasNewerExternalDraft,
    acceptExternalDraft,
    updateDraft,
    summary,
    ...actions,
  }
}
