import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NO_CHOICES } from '@/features/privacy/mask'
import { restoreDeep, unresolvedPlaceholders } from '@/features/privacy/restore'
import { ReviewedCase } from '@/features/privacy/session'
import { Language } from '@/features/privacy/strings'
import { ReviewChoices } from '@/features/privacy/types'
import type { AnalysisResponse } from './NoticeModalsAndResults'
import { getSampleNoticeText, SampleKey } from './SampleNoticeButtons'

type Upload = { name: string; chars: number } | null

/** The masked server response stays paired with the one mapping that can restore it. */
interface CaseResult {
  id: number
  reviewed: ReviewedCase
  masked: AnalysisResponse
}

function useAnalysisRequest() {
  const [result, setResult] = useState<CaseResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useRef(0)
  const caseId = useRef(0)
  const controller = useRef<AbortController | null>(null)

  /** Any response still in flight is ignored from here on. */
  const cancel = useCallback(() => {
    run.current++
    controller.current?.abort()
    setLoading(false)
  }, [])
  useEffect(() => cancel, [cancel])

  const submit = useCallback(
    async (reviewed: ReviewedCase, language: Language) => {
      cancel()
      const mine = run.current
      controller.current = new AbortController()
      setLoading(true)
      setError(null)
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ noticeText: reviewed.maskedText, language }),
          signal: controller.current.signal,
        })
        const data = await res.json()
        if (mine !== run.current) return
        if (!res.ok) throw new Error(data.error || 'Failed to analyze notice')
        setResult(previous => {
          const same = previous?.reviewed === reviewed
          return { id: same ? previous.id : ++caseId.current, reviewed, masked: data }
        })
      } catch (err: unknown) {
        if (mine === run.current) setError(err instanceof Error ? err.message : 'Analysis failed')
      } finally {
        if (mine === run.current) setLoading(false)
      }
    },
    [cancel]
  )

  return { result, setResult, loading, error, setError, submit, cancel }
}

function useRestored(result: CaseResult | null) {
  return useMemo(() => {
    if (!result) return null
    const { masked, reviewed } = result
    return {
      id: result.id,
      reviewed,
      masked,
      analysis: restoreDeep(masked, reviewed.mapping),
      issues: unresolvedPlaceholders(masked, reviewed.mapping, reviewed.maskedText),
    }
  }, [result])
}

function useLoadSample(load: (key: SampleKey, text: string) => void) {
  useEffect(() => {
    const handle = (event: Event) => {
      const key = (event as CustomEvent<SampleKey>).detail
      const text = getSampleNoticeText(key)
      if (text) load(key, text)
    }
    window.addEventListener('noticesaathi:load-sample', handle)
    return () => window.removeEventListener('noticesaathi:load-sample', handle)
  }, [load])
}

/** Where the current notice text came from. */
function useOrigin() {
  const [selectedSample, setSelectedSample] = useState<SampleKey | null>(null)
  const [uploadedFile, setUploadedFile] = useState<Upload>(null)
  return { selectedSample, setSelectedSample, uploadedFile, setUploadedFile }
}

/** Lets a slow upload check that the user has not moved on to something else. */
function useTextVersion() {
  const version = useRef(0)
  const textChanged = useCallback(() => {
    version.current++
  }, [])
  const beginUpload = useCallback(() => {
    const started = version.current
    return () => started === version.current
  }, [])
  return { textChanged, beginUpload }
}

/** The review panel and the masking decisions made in it, all held in memory. */
function usePrivacyPanel() {
  const [reviewOpen, setReviewOpen] = useState(false)
  const [choices, setChoices] = useState<ReviewChoices>(NO_CHOICES)
  const resetReview = useCallback(() => {
    setChoices(NO_CHOICES)
    setReviewOpen(false)
  }, [])
  return { reviewOpen, setReviewOpen, choices, setChoices, resetReview }
}

function useReviewActions({
  noticeText,
  language,
  setLanguage,
  request,
  setReviewOpen,
}: {
  noticeText: string
  language: Language
  setLanguage: (next: Language) => void
  request: ReturnType<typeof useAnalysisRequest>
  setReviewOpen: (open: boolean) => void
}) {
  const current = useRestored(request.result)

  /** Nothing is sent from here; the review opens first. */
  const openReview = () => {
    if (noticeText.trim().length < 20) {
      request.setError('Please enter at least 20 characters of the notice text.')
      return
    }
    request.setError(null)
    setReviewOpen(true)
  }

  const confirmReview = (reviewed: ReviewedCase) => {
    setReviewOpen(false)
    request.setResult(null)
    void request.submit(reviewed, language)
  }

  /** Re-runs only the approved masked text. Edited text must be reviewed again. */
  const changeLanguage = (next: Language) => {
    setLanguage(next)
    if (!current) return
    if (current.reviewed.source === noticeText) void request.submit(current.reviewed, next)
    else setReviewOpen(true)
  }

  return { current, openReview, confirmReview, changeLanguage }
}

export function useNoticeState(onSampleLoaded: () => void) {
  const [noticeText, setText] = useState('')
  const { selectedSample, setSelectedSample, uploadedFile, setUploadedFile } = useOrigin()
  const [language, setLanguage] = useState<Language>('en')
  const [isDraftModalOpen, setIsDraftModalOpen] = useState(false)
  const { reviewOpen, setReviewOpen, choices, setChoices, resetReview } = usePrivacyPanel()
  const request = useAnalysisRequest()
  const { cancel, setResult, setError } = request
  const { textChanged, beginUpload } = useTextVersion()

  /** Editing invalidates the review and any request made from the earlier text. */
  const setNoticeText = useCallback(
    (text: string) => {
      textChanged()
      cancel()
      setText(text)
      resetReview()
      if (text === '') setResult(null)
    },
    [cancel, resetReview, setResult, textChanged]
  )

  const startCase = useCallback(
    (text: string, sample: SampleKey | null, upload: Upload) => {
      setNoticeText(text)
      setSelectedSample(sample)
      setUploadedFile(upload)
      setIsDraftModalOpen(false)
      setResult(null)
      setError(null)
    },
    [setNoticeText, setSelectedSample, setUploadedFile, setResult, setError]
  )

  useLoadSample(
    useCallback(
      (key: SampleKey, text: string) => {
        startCase(text, key, null)
        onSampleLoaded()
      },
      [startCase, onSampleLoaded]
    )
  )

  const actions = useReviewActions({ noticeText, language, setLanguage, request, setReviewOpen })

  return {
    noticeText,
    setNoticeText,
    selectedSample,
    setSelectedSample,
    uploadedFile,
    startCase,
    language,
    loading: request.loading,
    error: request.error,
    setError,
    isDraftModalOpen,
    setIsDraftModalOpen,
    reviewOpen,
    closeReview: () => setReviewOpen(false),
    choices,
    setChoices,
    ...actions,
    beginUpload,
  }
}
