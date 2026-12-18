'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useScanUpload } from '@/features/scan/useScanUpload'
import { NO_CHOICES } from '@/features/privacy/mask'
import { restoreDeep } from '@/features/privacy/restore'
import type { ReviewedCase } from '@/features/privacy/session'
import type { Mapping, ReviewChoices } from '@/features/privacy/types'
import type { Language } from '@/features/privacy/strings'
import type { AnalysisResponse } from './NoticeModalsAndResults'
import type { SampleKey } from './SampleNoticeButtons'
import {
  computeWorkFlags,
  useIntakeChangeHandler,
  useSampleLoaders,
  type SelectedLibrarySample,
} from './useSampleLoaders'

export type { SelectedLibrarySample }

type CaseResult = { masked: AnalysisResponse; reviewed: ReviewedCase }
type Upload = { name: string; chars: number } | null

function newCaseId() {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function useAnalysisRequest() {
  const [result, setResult] = useState<CaseResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const currentCase = useRef<CaseResult | null>(null)
  const invalidate = useCallback(() => {
    request.current?.abort()
    currentCase.current = null
    setLoading(false)
    setError(null)
    setResult(null)
  }, [])
  useEffect(() => () => request.current?.abort(), [])
  async function submit(
    reviewed: ReviewedCase,
    language: Language,
    processing: 'rules' | 'providers'
  ) {
    invalidate()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ noticeText: reviewed.maskedText, language, processing }),
      })
      const data = await res.json()
      if (controller.signal.aborted) return
      if (res.status === 429 && processing === 'providers') {
        setError(
          'Analysis is temporarily unavailable. Retry later or choose rules-only processing.'
        )
        return
      }
      if (!res.ok) throw new Error('Analysis could not finish. Please retry.')
      const next = {
        masked: { ...data, analysisId: data.analysisId ?? newCaseId() },
        reviewed,
      }
      currentCase.current = next
      setResult(next)
    } catch {
      if (!controller.signal.aborted) setError('Analysis could not finish. Please retry.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  const updateMapping = (mapping: Mapping) => {
    const current = currentCase.current
    if (!current || current.masked !== result?.masked) return false
    const merged = new Map(current.reviewed.mapping)
    for (const [token, value] of mapping) {
      if (merged.has(token) && merged.get(token) !== value) return false
      merged.set(token, value)
    }
    const next = { ...current, reviewed: { ...current.reviewed, mapping: merged } }
    currentCase.current = next
    setResult(next)
    return true
  }
  return { result, loading, error, setError, invalidate, submit, updateMapping }
}

function useCaseIntake(invalidate: () => void) {
  const [noticeText, setText] = useState('')
  const [uploadedFile, setUploadedFile] = useState<Upload>(null)
  const [selectedSample, setSelectedSample] = useState<SampleKey | null>(null)
  const [selectedLibrarySample, setSelectedLibrarySample] = useState<SelectedLibrarySample | null>(
    null
  )
  const [reviewOpen, setReviewOpen] = useState(false)
  const [choices, setChoices] = useState<ReviewChoices>(NO_CHOICES)
  const setNoticeText = useCallback(
    (text: string) => {
      invalidate()
      setReviewOpen(false)
      setChoices(NO_CHOICES)
      setText(text)
    },
    [invalidate]
  )
  return {
    noticeText,
    setNoticeText,
    uploadedFile,
    setUploadedFile,
    selectedSample,
    setSelectedSample,
    selectedLibrarySample,
    setSelectedLibrarySample,
    reviewOpen,
    setReviewOpen,
    choices,
    setChoices,
  }
}

function useCaseModals(caseId?: string) {
  const empty = {
    id: caseId,
    isDraftModalOpen: false,
    isExportModalOpen: false,
    draftReplyText: '',
  }
  const [value, setValue] = useState(empty)
  const activeId = useRef(caseId)
  useEffect(() => {
    activeId.current = caseId
  }, [caseId])
  const state = value.id === caseId ? value : empty
  const update = (change: Partial<typeof empty>) => {
    if (activeId.current !== caseId) return
    setValue(previous => ({ ...(previous.id === caseId ? previous : empty), ...change }))
  }
  return {
    ...state,
    setIsDraftModalOpen: (next: boolean) => update({ isDraftModalOpen: next }),
    setIsExportModalOpen: (next: boolean) => update({ isExportModalOpen: next }),
    updateDraftForCurrent: (next: string) => update({ draftReplyText: next }),
  }
}

function useNoticeScan(params: {
  language: Language
  libraryOpen: boolean
  intake: ReturnType<typeof useCaseIntake>
  setProcessing: (next: 'rules' | 'providers') => void
}) {
  const { language, libraryOpen, intake, setProcessing } = params
  const libraryOpenRef = useRef(libraryOpen)
  useEffect(() => {
    libraryOpenRef.current = libraryOpen
  }, [libraryOpen])

  return useScanUpload(language, {
    onStart: () => {
      intake.setNoticeText('')
      intake.setUploadedFile(null)
      intake.setSelectedSample(null)
      intake.setSelectedLibrarySample(null)
      setProcessing('rules')
    },
    onText: (text, name) => {
      intake.setNoticeText(text)
      intake.setUploadedFile({ name, chars: text.length })
      intake.setSelectedSample(null)
      intake.setSelectedLibrarySample(null)
      if (!libraryOpenRef.current) intake.setReviewOpen(true)
    },
  })
}

export function useNoticeState(onSampleLoaded: () => void, libraryOpen = false) {
  const request = useAnalysisRequest()
  const intake = useCaseIntake(request.invalidate)
  const [language, setLanguage] = useState<Language>('en')
  const [processing, setProcessing] = useState<'rules' | 'providers'>('rules')
  const modals = useCaseModals(request.result?.masked.analysisId)
  const scan = useNoticeScan({ language, libraryOpen, intake, setProcessing })

  const { hasExistingWork, hasQuickWork } = computeWorkFlags({
    ...intake,
    scan,
    hasResult: Boolean(request.result),
    isLoading: request.loading,
  })
  const hasQuickWorkToProtect = useCallback(() => hasQuickWork, [hasQuickWork])
  // Bind both overwrite prompts to the current intake and scan review.
  // Progress ticks within one read should not invalidate a choice.
  const reading = Boolean(scan.progress)
  const { noticeText, uploadedFile } = intake
  const { edits } = scan
  const { token: workVersion } = useMemo(
    () => ({ noticeText, uploadedFile, edits, reading, token: Symbol('notice') }),
    [noticeText, uploadedFile, edits, reading]
  )
  const loaders = useSampleLoaders({
    workVersion,
    resetScan: scan.reset,
    setNoticeText: intake.setNoticeText,
    setSelectedSample: intake.setSelectedSample,
    setSelectedLibrarySample: intake.setSelectedLibrarySample,
    setUploadedFile: intake.setUploadedFile,
    setProcessing,
    onSampleLoaded,
    hasQuickWorkToProtect,
  })
  const updatePastedOrEditedText = useIntakeChangeHandler({
    ...intake,
    resetScan: scan.reset,
    setProcessing,
    clearPendingQuick: loaders.clearPendingQuick,
  })
  const displayAnalysis = useMemo(
    () =>
      request.result ? restoreDeep(request.result.masked, request.result.reviewed.mapping) : null,
    [request.result]
  )

  return {
    ...intake,
    ...modals,
    scan,
    language,
    setLanguage,
    processing,
    setProcessing: (next: 'rules' | 'providers') => {
      request.invalidate()
      setProcessing(next)
    },
    analysis: request.result?.masked ?? null,
    reviewed: request.result?.reviewed,
    displayAnalysis,
    updateMapping: request.updateMapping,
    loading: request.loading,
    error: request.error,
    openReview: () =>
      intake.noticeText.trim().length < 20
        ? request.setError('Enter at least 20 characters.')
        : intake.setReviewOpen(true),
    confirmReview: (reviewed: ReviewedCase) => {
      if (reviewed.source !== intake.noticeText) return
      intake.setReviewOpen(false)
      void request.submit(reviewed, language, processing)
    },
    loadSample: loaders.loadSample,
    loadLibrarySample: loaders.loadLibrarySample,
    hasExistingWork,
    workVersion,
    pendingQuickSample: loaders.pendingQuickSample,
    confirmQuickSample: loaders.confirmQuickSample,
    cancelQuickSample: loaders.clearPendingQuick,
    updatePastedOrEditedText,
  }
}
