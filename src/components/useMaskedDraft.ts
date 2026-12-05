'use client'

import { useEffect, useRef, useState } from 'react'
import type { DraftReply, ExtractedNotice } from '@/schemas/notice'
import { redactOutbound, type PrivacyContext } from '@/features/privacy/outbound'
import { restoreDeep } from '@/features/privacy/restore'
import type { ReviewedCase } from '@/features/privacy/session'
import type { Mapping } from '@/features/privacy/types'

export function useMaskedDraft(
  notice: ExtractedNotice,
  privacy: PrivacyContext,
  onDraftGenerated?: (text: string) => void
) {
  const [loading, setLoading] = useState(false)
  const [received, setReceived] = useState<{ draft: DraftReply; mapping: Mapping } | null>(null)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const currentNotice = useRef(notice)
  useEffect(() => {
    currentNotice.current = notice
    request.current?.abort()
  }, [notice])
  useEffect(() => () => request.current?.abort(), [])

  async function generate(notes?: ReviewedCase) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const expectedNotice = notice
    const stale = () => controller.signal.aborted || currentNotice.current !== expectedNotice
    setError('')
    setLoading(true)
    try {
      const result = await requestDraft(notice, privacy.reviewed, notes, controller.signal)
      if (stale()) return
      if (privacy.onMappingChange?.(result.mapping) === false) {
        setError('The case details changed while drafting. Please try again.')
        return
      }
      setReceived(result)
      onDraftGenerated?.(result.draft.fullReplyText)
    } catch {
      if (!stale()) setError('Draft generation failed. Please try again.')
    } finally {
      if (!stale()) setLoading(false)
    }
  }
  return {
    loading,
    error,
    setError,
    generate,
    draft: received ? restoreDeep(received.draft, received.mapping) : null,
  }
}

function combineReview(original: ReviewedCase | undefined, notes: ReviewedCase | undefined) {
  return {
    source: '',
    maskedText: '',
    hiddenCount: 0,
    ...original,
    mapping: new Map([...(original?.mapping ?? []), ...(notes?.mapping ?? [])]),
    revealed: original?.revealed ?? new Set<string>(),
  }
}

async function requestDraft(
  notice: ExtractedNotice,
  original: ReviewedCase | undefined,
  notes: ReviewedCase | undefined,
  signal: AbortSignal
) {
  const reviewed = combineReview(original, notes)
  const payload = redactOutbound({ notice }, reviewed)
  const res = await fetch('/api/draft-reply', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload.value, userNotes: notes?.maskedText ?? '' }),
  })
  const data = await res.json()
  if (!res.ok || !data.success) throw new Error('Draft failed')
  return { draft: data.draft as DraftReply, mapping: payload.mapping }
}
