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

function isInPlaceEdit(next: string, { inputType, data }: InputEvent) {
  if (!next.trim()) return false
  if (inputType === 'insertText' || inputType === 'insertCompositionText') {
    return data != null && data.trim() !== next.trim()
  }
  return inputType === 'insertLineBreak' || inputType?.startsWith('delete')
}

export function useIntakeChangeHandler(params: {
  resetScan: () => void
  setNoticeText: (next: string) => void
  setUploadedFile: (file: { name: string; chars: number } | null) => void
  setSelectedSample: (key: SampleKey | null) => void
  setSelectedLibrarySample: (sample: SelectedLibrarySample | null) => void
  setProcessing: (next: 'rules' | 'providers') => void
  clearPendingQuick: () => void
}) {
  const {
    resetScan,
    setNoticeText,
    setUploadedFile,
    setSelectedSample,
    setSelectedLibrarySample,
    setProcessing,
    clearPendingQuick,
  } = params
  return useCallback(
    (next: string, edit: InputEvent) => {
      // Pasted or dropped notices can share a complete header. Only ordinary
      // edits within the current text may carry forward provider permission.
      if (!isInPlaceEdit(next, edit)) setProcessing('rules')
      resetScan()
      setNoticeText(next)
      setUploadedFile(null)
      setSelectedSample(null)
      setSelectedLibrarySample(null)
      clearPendingQuick()
    },
    [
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
  workVersion: symbol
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
  const { workVersion } = params
  const [pending, setPendingQuickSample] = useState<{
    version: symbol
    key: SampleKey
    text: string
  } | null>(null)
  const pendingQuickSample = pending?.version === workVersion ? pending : null
  const requestReplacement = useCallback(
    (key: SampleKey, text: string) => setPendingQuickSample({ key, text, version: workVersion }),
    [workVersion]
  )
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
      hasQuickWorkToProtect() ? requestReplacement(key, text) : commitQuickSample(key, text),
    [hasQuickWorkToProtect, requestReplacement, commitQuickSample]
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

  useLoadSampleEvent(
    params.hasQuickWorkToProtect,
    requestReplacement,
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
