'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import {
  MAX_NOTICE_CHARS,
  pageText,
  ScanError,
  type ScanDocument,
  type ScanLanguage,
} from './model'
import { emptyReview, reviewedText, setPageText, type ReviewEdits } from './review'
import { useScanJob } from './useScanJob'

type UploadCallbacks = { onStart: () => void; onText: (text: string, filename: string) => void }

function removePageEdits(edits: ReviewEdits, page?: number): ReviewEdits {
  if (page === undefined) return emptyReview()
  const pages = { ...edits.pages }
  delete pages[page]
  const replacements = Object.fromEntries(
    Object.entries(edits.replacements).filter(([key]) => !key.startsWith(page + ':'))
  )
  return { pages, replacements }
}

function useReview(doc: ScanDocument | null) {
  const [edits, setEdits] = useState<ReviewEdits>(emptyReview)
  const [accepted, setAccepted] = useState(false)
  const text = useMemo(() => (doc ? reviewedText(doc, edits) : ''), [doc, edits])
  const correct = (id: string, value: string) => {
    setAccepted(false)
    setEdits(current => ({ ...current, replacements: { ...current.replacements, [id]: value } }))
  }
  const correctPage = (page: number, value: string) => {
    setAccepted(false)
    setEdits(current => (doc ? setPageText(doc, current, page, value) : current))
  }
  const clearEdits = useCallback((page?: number) => {
    setAccepted(false)
    setEdits(current => removePageEdits(current, page))
  }, [])
  return { edits, accepted, setAccepted, text, correct, correctPage, clearEdits }
}

function isUneditedDigitalPdf(
  doc: ScanDocument | null,
  { edits, text }: ReturnType<typeof useReview>
) {
  return (
    doc?.kind === 'pdf' &&
    doc.pages.every(p => p.mode === 'digital') &&
    Object.keys(edits.replacements).length === 0 &&
    Object.keys(edits.pages).length === 0 &&
    text.trim().length >= 20 &&
    text.length <= MAX_NOTICE_CHARS
  )
}

export function useScanUpload(language: ScanLanguage, { onStart, onText }: UploadCallbacks) {
  const [ocrLanguage, setOcrLanguage] = useState<ScanLanguage | null>(null)
  const [filename, setFilename] = useState('')
  const [document, setDocument] = useState<ScanDocument | null>(null)
  const fileRef = useRef<File | null>(null)
  const rotation = useRef(0)
  const selectedLanguage = ocrLanguage ?? language
  const review = useReview(document)
  const { clearEdits, setAccepted } = review
  const { read, resetJob, progress, error } = useScanJob({
    language: selectedLanguage,
    onRead: () => setAccepted(false),
    onResult(result, page) {
      if (result.kind === 'text') {
        if (!result.pages[0]) throw new ScanError('unreadable')
        onText(pageText(result.pages[0]), result.name)
        setFilename('')
        fileRef.current = null
        return
      }
      setDocument(result)
      clearEdits(page)
    },
  })

  const reset = useCallback(() => {
    resetJob()
    fileRef.current = null
    rotation.current = 0
    setFilename('')
    setDocument(null)
    clearEdits()
  }, [resetJob, clearEdits])

  const start = (file: File) => {
    reset()
    onStart()
    fileRef.current = file
    setFilename(file.name)
    void read(file)
  }

  const reread = (page?: number, rotate = false) => {
    if (!fileRef.current) return
    if (rotate) rotation.current = (rotation.current + 90) % 360
    void read(fileRef.current, { rotation: rotation.current, forcePage: page })
  }

  const canUseDigital = !progress && !error && isUneditedDigitalPdf(document, review)
  const useDigitalText = () => {
    if (document && canUseDigital) {
      onText(review.text, document.name)
      reset()
    }
  }
  return {
    filename,
    document,
    progress,
    error,
    ...review,
    selectedLanguage,
    setOcrLanguage,
    start,
    reset,
    reread,
    canUseDigital,
    useDigitalText,
  }
}

export type ScanUpload = ReturnType<typeof useScanUpload>
