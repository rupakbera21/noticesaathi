'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ScanOptions, ScanProgress } from './extract'
import { ScanError, type ScanDocument, type ScanErrorCode } from './model'

const dispose = (doc: ScanDocument | null, retained?: ScanDocument) => {
  const kept = new Set(retained?.pages.map(p => p.preview))
  doc?.pages.forEach(({ preview }) => {
    if (preview && !kept.has(preview)) URL.revokeObjectURL(preview)
  })
}

type Callbacks = Pick<ScanOptions, 'language'> & {
  onResult: (doc: ScanDocument, forcePage?: number) => void
  onRead: () => void
}
type RetryOptions = Pick<ScanOptions, 'rotation' | 'forcePage'>

export function useScanJob({ language, onResult, onRead }: Callbacks) {
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [error, setError] = useState<ScanErrorCode | null>(null)
  const original = useRef<ScanDocument | null>(null)
  const job = useRef<AbortController | null>(null)

  const clear = useCallback(() => {
    job.current?.abort()
    job.current = null
    dispose(original.current)
    original.current = null
  }, [])

  const resetJob = useCallback(() => {
    clear()
    setProgress(null)
    setError(null)
  }, [clear])

  useEffect(() => clear, [clear])

  async function read(file: File, override: RetryOptions = {}) {
    job.current?.abort()
    const controller = new AbortController()
    job.current = controller
    setProgress({ stage: 'opening' })
    setError(null)
    onRead()
    const existing = original.current ?? undefined
    try {
      const { extractNotice } = await import('./extract')
      const result = await extractNotice(file, {
        language,
        signal: controller.signal,
        progress: value => {
          if (job.current === controller) setProgress(value)
        },
        ...override,
        existing,
      })
      if (job.current !== controller) {
        dispose(result, existing)
        return
      }
      dispose(original.current, result)
      original.current = result
      onResult(result, override.forcePage)
    } catch (err) {
      if (job.current === controller) setError(err instanceof ScanError ? err.code : 'engine')
    } finally {
      if (job.current === controller) {
        job.current = null
        setProgress(null)
      }
    }
  }

  return { read, resetJob, progress, error }
}
