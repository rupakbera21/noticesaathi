'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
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
import { redactOutbound, type PrivacyContext } from '@/features/privacy/outbound'
import { restoreDeep } from '@/features/privacy/restore'
import type { Mapping } from '@/features/privacy/types'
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

type DraftReady = (
  text: string,
  details: PersonalDetailsReview,
  revision: number,
  masked?: string
) => void

function prepareRefreshedDraft(text: string, privacy: PrivacyContext, mapping: Mapping) {
  const masked = privacy.reviewed
    ? redactOutbound(text, { ...privacy.reviewed, mapping })
    : { value: text, mapping }
  if (privacy.onMappingChange?.(masked.mapping) === false) return null
  return {
    display: restoreDeep(text, mapping),
    masked: privacy.onMappingChange ? masked.value : undefined,
  }
}

function useExportActions(params: {
  notice: ExtractedNotice
  privacy: PrivacyContext
  originalDeadline: DeadlineSnapshot
  personalDetails: PersonalDetailsReview
  draftRevision: RefObject<number>
  onDraftReady: DraftReady
}) {
  const [draftLoading, setDraftLoading] = useState(false)
  const [error, setError] = useState('')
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
    const startingRevision = params.draftRevision.current
    setError('')
    setDraftLoading(true)
    try {
      const reviewedNotice = buildReviewedNotice(params.notice, snapshot, params.originalDeadline)
      const outbound = redactOutbound({ notice: reviewedNotice }, params.privacy.reviewed)
      const res = await fetch('/api/draft-reply', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(outbound.value),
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
      const draft = prepareRefreshedDraft(
        data.draft.fullReplyText,
        params.privacy,
        outbound.mapping
      )
      if (!draft) {
        setError(
          'The case details changed while drafting. Click Refresh Structured Draft to retry.'
        )
        return
      }
      params.onDraftReady(draft.display, snapshot, startingRevision, draft.masked)
    } catch {
      if (!controller.signal.aborted) {
        setError('Could not refresh draft from server; you can continue editing the draft below.')
      }
    } finally {
      if (!controller.signal.aborted) setDraftLoading(false)
    }
  }

  return {
    draftLoading,
    error,
    setError,
    handleGenerateStructuredDraft,
  }
}

function useExportCopy(
  summary: ExportSummaryData,
  hasReviewed: boolean,
  setError: (text: string) => void
) {
  const [copied, setCopied] = useState(false)
  const handleCopy = async () => {
    if (!hasReviewed) return
    setError('')
    try {
      await navigator.clipboard.writeText(formatExportAsMarkdown(summary))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Copy failed. Download the file or copy text directly.')
    }
  }

  return { copied, setCopied, handleCopy }
}

function useEditableExportDraft(
  personalDetails: PersonalDetailsReview,
  defaultDraft: string,
  initialDraftText?: string,
  onDraftTextChange?: (next: string, masked?: string) => void
) {
  const [editedDraft, setEditedDraft] = useState<{
    text: string
    externalAtStart: string | undefined
  } | null>(null)
  const [pendingDraft, setPendingDraft] = useState<{
    text: string
    details: PersonalDetailsReview
    masked?: string
  } | null>(null)
  const draftRevision = useRef(0)

  // Count committed changes, including a draft changing away from and back to its original text.
  useLayoutEffect(() => {
    draftRevision.current += 1
  }, [initialDraftText])

  const draftText = editedDraft?.text ?? (initialDraftText || defaultDraft)
  const refreshedDraft =
    pendingDraft && personalDetailsMatch(pendingDraft.details, personalDetails)
      ? pendingDraft.text
      : null
  const hasNewerDraft = Boolean(
    (refreshedDraft !== null && refreshedDraft !== draftText) ||
    (editedDraft &&
      initialDraftText &&
      initialDraftText !== editedDraft.externalAtStart &&
      initialDraftText !== editedDraft.text)
  )

  const updateDraft = (next: string, startNewDraft = false, masked?: string) => {
    draftRevision.current += 1
    setEditedDraft(previous => ({
      text: next,
      externalAtStart:
        startNewDraft || !previous || initialDraftText === previous.text
          ? initialDraftText
          : previous.externalAtStart,
    }))
    if (masked !== undefined) onDraftTextChange?.(next, masked)
    else onDraftTextChange?.(next)
  }

  const acceptNewerDraft = () => {
    setPendingDraft(null)
    if (refreshedDraft !== null && refreshedDraft !== draftText) {
      updateDraft(refreshedDraft, true, pendingDraft?.masked)
    } else {
      draftRevision.current += 1
      setEditedDraft(null)
    }
  }

  const onDraftReady = (
    text: string,
    details: PersonalDetailsReview,
    startingRevision: number,
    masked?: string
  ) => {
    if (draftRevision.current !== startingRevision) {
      setPendingDraft({ text, details, masked })
      return
    }
    setPendingDraft(null)
    updateDraft(text, true, masked)
  }

  return { draftText, hasNewerDraft, acceptNewerDraft, updateDraft, draftRevision, onDraftReady }
}

export function useExportSummaryController(
  analysis: ExportAnalysisInput,
  _isOpen: boolean,
  initialDraftText?: string,
  onDraftTextChange?: (next: string, masked?: string) => void,
  privacy: PrivacyContext = {}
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
  const defaultDraft = useMemo(
    () => buildDefaultEditableDraft(analysis.notice, personalDetails, checklist),
    [analysis.notice, personalDetails, checklist]
  )
  const { draftText, hasNewerDraft, acceptNewerDraft, updateDraft, draftRevision, onDraftReady } =
    useEditableExportDraft(personalDetails, defaultDraft, initialDraftText, onDraftTextChange)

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

  const actions = useExportActions({
    notice: analysis.notice,
    privacy,
    originalDeadline: analysis.deadline,
    personalDetails,
    draftRevision,
    onDraftReady,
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
    hasNewerDraft,
    acceptNewerDraft,
    updateDraft,
    summary,
    ...actions,
    ...useExportCopy(summary, hasReviewed, actions.setError),
  }
}
