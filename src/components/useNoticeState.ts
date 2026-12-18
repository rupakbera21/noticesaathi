'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useScanUpload } from '@/features/scan/useScanUpload'
import { NO_CHOICES } from '@/features/privacy/mask'
import { restoreDeep } from '@/features/privacy/restore'
import type { ReviewedCase } from '@/features/privacy/session'
import type { Mapping, ReviewChoices } from '@/features/privacy/types'
import type { Language } from '@/features/privacy/strings'
import type { AnalysisResponse } from './NoticeModalsAndResults'
import { getSampleNoticeText, type SampleKey } from './SampleNoticeButtons'
import type { SampleCatalogueItem } from '@/features/samples/types'

export type SelectedLibrarySample = Pick<SampleCatalogueItem, 'id' | 'title' | 'categoryLabel'>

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
    // Check and publish synchronously: two responses can complete before React renders.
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

function useSampleLoaders(params: {
  resetScan: () => void
  setNoticeText: (text: string) => void
  setSelectedSample: (key: SampleKey | null) => void
  setSelectedLibrarySample: (sample: SelectedLibrarySample | null) => void
  setUploadedFile: (file: Upload) => void
  onSampleLoaded: () => void
}) {
  const {
    resetScan,
    setNoticeText,
    setSelectedSample,
    setSelectedLibrarySample,
    setUploadedFile,
    onSampleLoaded,
  } = params

  const loadSample = useCallback(
    (key: SampleKey, text: string) => {
      resetScan()
      setNoticeText(text)
      setSelectedSample(key)
      setSelectedLibrarySample(null)
      setUploadedFile(null)
    },
    [resetScan, setNoticeText, setSelectedSample, setSelectedLibrarySample, setUploadedFile]
  )

  const loadLibrarySample = useCallback(
    (item: SampleCatalogueItem) => {
      resetScan()
      setNoticeText(item.rawText)
      setSelectedSample(null)
      setSelectedLibrarySample({
        id: item.id,
        title: item.title,
        categoryLabel: item.categoryLabel,
      })
      setUploadedFile(null)
      onSampleLoaded()
    },
    [
      resetScan,
      setNoticeText,
      setSelectedSample,
      setSelectedLibrarySample,
      setUploadedFile,
      onSampleLoaded,
    ]
  )

  useEffect(() => {
    const load = (event: Event) => {
      const key = (event as CustomEvent<SampleKey>).detail
      const text = getSampleNoticeText(key)
      if (text) {
        loadSample(key, text)
        onSampleLoaded()
      }
    }
    window.addEventListener('noticesaathi:load-sample', load)
    return () => window.removeEventListener('noticesaathi:load-sample', load)
  }, [loadSample, onSampleLoaded])

  return { loadSample, loadLibrarySample }
}

export function useNoticeState(onSampleLoaded: () => void) {
  const request = useAnalysisRequest()
  const intake = useCaseIntake(request.invalidate)
  const {
    setNoticeText,
    setUploadedFile,
    setSelectedSample,
    setSelectedLibrarySample,
    setReviewOpen,
  } = intake
  const [language, setLanguage] = useState<Language>('en')
  const [processing, setProcessing] = useState<'rules' | 'providers'>('rules')
  const modals = useCaseModals(request.result?.masked.analysisId)
  const scan = useScanUpload(language, {
    onStart: () => {
      setNoticeText('')
      setUploadedFile(null)
      setSelectedSample(null)
      setSelectedLibrarySample(null)
    },
    onText: (text, name) => {
      setNoticeText(text)
      setUploadedFile({ name, chars: text.length })
      setSelectedSample(null)
      setSelectedLibrarySample(null)
      setReviewOpen(true)
    },
  })
  const { loadSample, loadLibrarySample } = useSampleLoaders({
    resetScan: scan.reset,
    setNoticeText,
    setSelectedSample,
    setSelectedLibrarySample,
    setUploadedFile,
    onSampleLoaded,
  })
  const displayAnalysis = useMemo(
    () =>
      request.result ? restoreDeep(request.result.masked, request.result.reviewed.mapping) : null,
    [request.result]
  )
  const openReview = () => {
    if (intake.noticeText.trim().length < 20)
      return request.setError('Enter at least 20 characters.')
    setReviewOpen(true)
  }
  const confirmReview = (reviewed: ReviewedCase) => {
    if (reviewed.source !== intake.noticeText) return
    setReviewOpen(false)
    void request.submit(reviewed, language, processing)
  }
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
    openReview,
    confirmReview,
    loadSample,
    loadLibrarySample,
  }
}
