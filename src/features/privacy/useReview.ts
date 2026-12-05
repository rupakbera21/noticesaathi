import { useEffect, useMemo, useRef, useState } from 'react'
import { buildMask } from './mask'
import { selectedRange } from './selection'
import { MaskSpan, ReviewChoices } from './types'

export type PhraseProblem = 'short' | 'missing' | null

export function useReview(
  source: string,
  choices: ReviewChoices,
  onChange: (next: ReviewChoices) => void,
  reservedTokens: readonly string[] = []
) {
  const result = useMemo(
    () => buildMask(source, choices, reservedTokens),
    [source, choices, reservedTokens]
  )
  const noticeRef = useRef<HTMLDivElement>(null)
  const [selection, setSelection] = useState('')

  useEffect(() => {
    const read = () => {
      const root = noticeRef.current
      const range = root ? selectedRange(root) : null
      // Keep the last selection while focus moves to the button that uses it.
      if (range) setSelection(source.slice(range.start, range.end).trim())
      else if (window.getSelection()?.isCollapsed === false) setSelection('')
    }
    document.addEventListener('selectionchange', read)
    return () => document.removeEventListener('selectionchange', read)
  }, [source])

  const addPhrase = (raw: string): PhraseProblem => {
    const phrase = raw.trim()
    if (phrase.length < 2) return 'short'
    const next = { ...choices, phrases: [...new Set([...choices.phrases, phrase])] }
    if (!buildMask(source, next, reservedTokens).spans.some(s => s.manualPhrase === phrase))
      return 'missing'
    onChange(next)
    return null
  }
  const removePhrase = (phrase: string) =>
    onChange({ ...choices, phrases: choices.phrases.filter(p => p !== phrase) })
  const toggle = (span: MaskSpan) => {
    if (span.manualPhrase !== null) return removePhrase(span.manualPhrase)
    const revealed = new Set(choices.revealed)
    if (!revealed.delete(span.key)) revealed.add(span.key)
    onChange({ ...choices, revealed })
  }
  const maskAll = () => onChange({ ...choices, revealed: new Set() })
  const revealAll = () =>
    onChange({ phrases: [], revealed: new Set(buildMask(source).spans.map(s => s.key)) })
  const hideSelection = () => {
    addPhrase(selection)
    setSelection('')
    window.getSelection()?.removeAllRanges()
  }

  return {
    result,
    noticeRef,
    selection,
    addPhrase,
    removePhrase,
    toggle,
    maskAll,
    revealAll,
    hideSelection,
  }
}
