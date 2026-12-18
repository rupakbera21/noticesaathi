'use client'

import { useCallback, useEffect, useState } from 'react'
import { getSampleNoticeText, type SampleKey } from './SampleNoticeButtons'
import type { SampleCatalogueItem } from '@/features/samples/types'
import type { useScanUpload } from '@/features/scan/useScanUpload'

export type SelectedLibrarySample = Pick<SampleCatalogueItem, 'id' | 'title' | 'categoryLabel'>

export function computeWorkFlags(params: {
  uploadedFile: { name: string; chars: number } | null
  noticeText: string
  selectedSample: SampleKey | null
  selectedLibrarySample: SelectedLibrarySample | null
  scan: ReturnType<typeof useScanUpload>
  hasResult: boolean
  isLoading: boolean
}) {
  const { uploadedFile, noticeText, selectedSample, selectedLibrarySample, scan } = params
  const hasEdits =
    Object.keys(scan.edits.pages).length > 0 || Object.keys(scan.edits.replacements).length > 0
  const hasScanWork =
    [uploadedFile, scan.filename, scan.document, scan.progress, scan.error].some(Boolean) ||
    hasEdits
  const hasText = noticeText.trim().length > 0
  const activeOrDone = params.hasResult || params.isLoading
  const hasExistingWork = hasScanWork || hasText || activeOrDone
  const hasUnmarkedText = hasText && !selectedSample && !selectedLibrarySample
  const hasQuickWork = hasScanWork || activeOrDone || hasUnmarkedText
  return { hasExistingWork, hasQuickWork }
}

export function useIntakeChangeHandler(params: {
  noticeText: string
  selectedSample: SampleKey | null
  selectedLibrarySample: SelectedLibrarySample | null
  uploadedFile: { name: string; chars: number } | null
  resetScan: () => void
  setNoticeText: (next: string) => void
  setUploadedFile: (file: { name: string; chars: number } | null) => void
  setSelectedSample: (key: SampleKey | null) => void
  setSelectedLibrarySample: (sample: SelectedLibrarySample | null) => void
  setProcessing: (next: 'rules' | 'providers') => void
  clearPendingQuick: () => void
}) {
  const {
    noticeText,
    selectedSample,
    selectedLibrarySample,
    uploadedFile,
    resetScan,
    setNoticeText,
    setUploadedFile,
    setSelectedSample,
    setSelectedLibrarySample,
    setProcessing,
    clearPendingQuick,
  } = params
  return useCallback(
    (next: string) => {
      const prevTrim = noticeText.trim()
      const nextTrim = next.trim()
      const hadPreviousSource = Boolean(selectedSample || selectedLibrarySample || uploadedFile)
      const isDifferentPaste =
        hadPreviousSource &&
        nextTrim.length > 0 &&
        !nextTrim.includes(prevTrim.slice(0, 40)) &&
        !prevTrim.includes(nextTrim.slice(0, 40))
      if (isDifferentPaste) setProcessing('rules')
      resetScan()
      setNoticeText(next)
      setUploadedFile(null)
      setSelectedSample(null)
      setSelectedLibrarySample(null)
      clearPendingQuick()
    },
    [
      noticeText,
      selectedSample,
      selectedLibrarySample,
      uploadedFile,
      resetScan,
      setNoticeText,
      setUploadedFile,
      setSelectedSample,
      setSelectedLibrarySample,
      setProcessing,
      clearPendingQuick,
    ]
  )
}

function useLoadSampleEvent(
  hasQuickWorkToProtect: () => boolean,
  onConfirm: (key: SampleKey, text: string) => void,
  commitQuickSample: (key: SampleKey, text: string) => void,
  onSampleLoaded: () => void
) {
  useEffect(() => {
    const load = (event: Event) => {
      const key = (event as CustomEvent<SampleKey>).detail
      const text = getSampleNoticeText(key)
      if (!text) return
      if (hasQuickWorkToProtect()) return onConfirm(key, text)
      commitQuickSample(key, text)
      onSampleLoaded()
    }
    window.addEventListener('noticesaathi:load-sample', load)
    return () => window.removeEventListener('noticesaathi:load-sample', load)
  }, [hasQuickWorkToProtect, onConfirm, commitQuickSample, onSampleLoaded])
}

interface UseSampleLoadersParams {
  resetScan: () => void
  setNoticeText: (text: string) => void
  setSelectedSample: (key: SampleKey | null) => void
  setSelectedLibrarySample: (sample: SelectedLibrarySample | null) => void
  setUploadedFile: (file: { name: string; chars: number } | null) => void
  setProcessing: (next: 'rules' | 'providers') => void
  onSampleLoaded: () => void
  hasQuickWorkToProtect: () => boolean
}

export function useSampleLoaders(params: UseSampleLoadersParams) {
  const [pendingQuickSample, setPendingQuickSample] = useState<{
    key: SampleKey
    text: string
  } | null>(null)
  const commitQuickSample = useCallback(
    (key: SampleKey, text: string) => {
      params.resetScan()
      params.setNoticeText(text)
      params.setSelectedSample(key)
      params.setSelectedLibrarySample(null)
      params.setUploadedFile(null)
      params.setProcessing('rules')
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      params.resetScan,
      params.setNoticeText,
      params.setSelectedSample,
      params.setSelectedLibrarySample,
      params.setUploadedFile,
      params.setProcessing,
    ]
  )

  const { hasQuickWorkToProtect } = params
  const loadSample = useCallback(
    (key: SampleKey, text: string) =>
      hasQuickWorkToProtect() ? setPendingQuickSample({ key, text }) : commitQuickSample(key, text),
    [hasQuickWorkToProtect, commitQuickSample]
  )

  const loadLibrarySample = useCallback(
    (item: SampleCatalogueItem) => {
      params.resetScan()
      params.setNoticeText(item.rawText)
      params.setSelectedSample(null)
      params.setSelectedLibrarySample({
        id: item.id,
        title: item.title,
        categoryLabel: item.categoryLabel,
      })
      params.setUploadedFile(null)
      params.setProcessing('rules')
      setPendingQuickSample(null)
      params.onSampleLoaded()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      params.resetScan,
      params.setNoticeText,
      params.setSelectedSample,
      params.setSelectedLibrarySample,
      params.setUploadedFile,
      params.setProcessing,
      params.onSampleLoaded,
    ]
  )

  useLoadSampleEvent(
    params.hasQuickWorkToProtect,
    useCallback((key: SampleKey, text: string) => setPendingQuickSample({ key, text }), []),
    commitQuickSample,
    params.onSampleLoaded
  )

  return {
    loadSample,
    loadLibrarySample,
    pendingQuickSample,
    clearPendingQuick: useCallback(() => setPendingQuickSample(null), []),
    confirmQuickSample: () => {
      if (!pendingQuickSample) return
      const { key, text } = pendingQuickSample
      setPendingQuickSample(null)
      commitQuickSample(key, text)
    },
  }
}
