import { useEffect, useMemo, useRef, useState } from 'react'
import { DraftReply, ExtractedNotice } from '@/schemas/notice'
import { maskNotes, restoreDeep, unresolvedPlaceholders } from './restore'
import { ReviewedCase } from './session'
import { Mapping } from './types'

export const MAX_NOTES_CHARS = 2000

interface Received {
  masked: DraftReply
  mapping: Mapping
  sent: string
}

/** Placeholders the draft was expected to carry but does not. */
function omittedTokens(notice: ExtractedNotice, notes: string, draft: DraftReply): string[] {
  const identity = [notice.taxpayerGstin, notice.noticeReferenceNumber, notice.taxpayerTradeName]
  const expected = [...identity, notes].join(' ').match(/\[[A-Z]+_\d+\]/g) ?? []
  const output = JSON.stringify(draft)
  return [...new Set(expected)].filter(token => !output.includes(token))
}

export function useDraftReply(notice: ExtractedNotice, reviewed: ReviewedCase) {
  const [userNotes, setUserNotes] = useState('')
  const [received, setReceived] = useState<Received | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const notes = useMemo(
    () => maskNotes(userNotes, reviewed.mapping, reviewed.revealed, reviewed.maskedText),
    [userNotes, reviewed]
  )
  const notesTooLong = notes.text.length > MAX_NOTES_CHARS

  async function generate() {
    if (notesTooLong) return
    controller.current = new AbortController()
    const { signal } = controller.current
    setLoading(true)
    setFailed(false)
    try {
      const res = await fetch('/api/draft-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notice, userNotes: notes.text }),
        signal,
      })
      const data = await res.json()
      if (signal.aborted) return
      if (!data.success) return setFailed(true)
      setReceived({ masked: data.draft, mapping: notes.mapping, sent: notes.text })
    } catch {
      if (!signal.aborted) setFailed(true)
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }

  const view = useMemo(() => {
    if (!received) return null
    const { masked, mapping, sent } = received
    return {
      draft: restoreDeep(masked, mapping),
      unresolved: unresolvedPlaceholders(masked, mapping, `${reviewed.maskedText} ${sent}`),
      omitted: omittedTokens(notice, sent, masked).map(token => mapping.get(token) ?? token),
    }
  }, [received, notice, reviewed])

  return {
    userNotes,
    setUserNotes,
    sentNotes: notes.text,
    notesTooLong,
    view,
    loading,
    failed,
    generate,
  }
}
