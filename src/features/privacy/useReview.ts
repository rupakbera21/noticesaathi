import { useEffect, useMemo, useRef, useState } from 'react'
import { buildMask, findOccurrences } from './mask'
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
    const manual = buildMask(source, next, reservedTokens).spans.filter(
      s => s.manualPhrase !== null
    )
    const covered = (start: number, end: number) => {
      for (const span of manual) {
        if (span.start > start) break
        start = Math.max(start, span.end)
        if (start >= end) return true
      }
      return false
    }
    if (
      !findOccurrences(source, phrase, false, true).length ||
      next.phrases.some(value =>
        findOccurrences(source, value, false, true).some(({ start, end }) => !covered(start, end))
      )
    )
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
    onChange({
      ...choices,
      revealed: new Set(result.spans.filter(s => s.manualPhrase === null).map(s => s.key)),
    })
  const hideSelection = (): PhraseProblem => {
    const problem = addPhrase(selection)
    if (problem) return problem
    setSelection('')
    window.getSelection()?.removeAllRanges()
    return null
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
