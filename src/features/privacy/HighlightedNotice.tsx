'use client'

import React from 'react'
import { Copy } from './strings'
import { MaskSpan } from './types'

interface Props {
  source: string
  spans: MaskSpan[]
  copy: Copy
  onToggle: (span: MaskSpan) => void
}

function Suggestion({
  span,
  copy,
  onToggle,
}: { span: MaskSpan } & Omit<Props, 'source' | 'spans'>) {
  const manual = span.manualPhrase !== null
  const category = copy.category[span.category]
  const doubt = span.confidence === 'possible' ? ` (${copy.check})` : ''
  const activate = () => {
    // A drag that ends on a highlight is a text selection, not a tap.
    if (window.getSelection()?.isCollapsed === false) return
    onToggle(span)
  }
  return (
    <span
      role="button"
      tabIndex={0}
      aria-pressed={span.masked}
      aria-label={
        manual ? copy.removeMask(span.value) : `${copy.toggle(category, span.value)}${doubt}`
      }
      onClick={activate}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        onToggle(span)
      }}
      data-testid="privacy-suggestion"
      data-category={span.category}
      className={`cursor-pointer rounded-md border px-1 py-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${
        span.masked
          ? 'border-indigo-400 bg-indigo-100 dark:border-indigo-500 dark:bg-indigo-950'
          : 'border-dashed border-amber-500 bg-amber-50 dark:bg-amber-950/40'
      }`}
    >
      <span data-start={span.start}>{span.value}</span>
      <span
        aria-hidden="true"
        className="ms-1 inline-block max-w-full select-none font-sans text-[10px] font-bold text-[var(--text-secondary)]"
      >
        {span.masked ? '🔒' : '👁'} {category} · {span.masked ? copy.hidden : copy.shown}
        {span.category === 'GSTIN' && ` · ${copy.includesPan}`}
        {span.confidence === 'possible' && ` · ${copy.check}`}
      </span>
    </span>
  )
}

export const HighlightedNotice = React.forwardRef<HTMLDivElement, Props>(function HighlightedNotice(
  { source, spans, copy, onToggle },
  ref
) {
  const parts: React.ReactNode[] = []
  let cursor = 0
  const plain = (end: number) => {
    if (end > cursor) {
      parts.push(
        <span key={`text-${cursor}`} data-start={cursor}>
          {source.slice(cursor, end)}
        </span>
      )
    }
  }
  for (const span of spans) {
    plain(span.start)
    parts.push(<Suggestion key={span.start} span={span} copy={copy} onToggle={onToggle} />)
    cursor = span.end
  }
  plain(source.length)
  return (
    <div
      ref={ref}
      role="group"
      aria-label={copy.noticeLabel}
      data-testid="privacy-notice"
      className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3 font-mono text-xs leading-8 [overflow-wrap:anywhere] text-[var(--text-primary)]"
    >
      {parts}
    </div>
  )
})
