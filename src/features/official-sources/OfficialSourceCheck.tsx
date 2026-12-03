'use client'

import { useState } from 'react'
import {
  OFFICIAL_SOURCE_CONFIGS,
  type OfficialSourceConfig,
  type OfficialSourceKey,
} from './catalogs'
import { getComparison, snapshotSchema, sourceStatus, type Snapshot } from './evidence'

const sourceLink =
  'rounded-sm font-bold text-[var(--color-primary)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-500 dark:text-[var(--accent)]'

function EvidenceSources({
  config,
  snapshot,
}: {
  config: OfficialSourceConfig
  snapshot: Snapshot | null
}) {
  return (
    <ol className="space-y-3">
      {config.sources.map(source => {
        const fetched = snapshot?.sources[source.id]
        const excerpt = fetched?.status === 'matched' ? fetched.excerpt : undefined
        return (
          <li
            className="min-w-0 space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3 sm:p-4"
            key={source.id}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <a href={source.url} target="_blank" rel="noopener noreferrer" className={sourceLink}>
                {source.title}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <span className="text-xs text-[var(--text-secondary)]">{sourceStatus(fetched)}</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">{source.kind}</p>
            {excerpt ? (
              <blockquote className="break-words border-s-2 border-[var(--border-subtle)] ps-3">
                {excerpt}
              </blockquote>
            ) : (
              <p>{source.summary}</p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function OfficialSourceCheck({ noticeKey = 'asmt10' }: { noticeKey?: OfficialSourceKey }) {
  const config = OFFICIAL_SOURCE_CONFIGS[noticeKey]
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'loaded' | 'fallback'>('idle')

  async function loadSnapshot() {
    if (status !== 'idle') return
    setStatus('loading')
    try {
      const response = await fetch(config.snapshotPath, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) throw Error('No saved source file')
      setSnapshot(snapshotSchema.parse(await response.json()))
      setStatus('loaded')
    } catch {
      setStatus('fallback')
    }
  }

  return (
    <details
      lang="en"
      onToggle={event => {
        if (event.currentTarget.open) void loadSnapshot()
      }}
      data-testid="official-source-check"
      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)]"
    >
      <summary className="cursor-pointer rounded-2xl px-4 py-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 sm:px-5">
        {config.summaryTitle}
      </summary>
      <div className="space-y-3 px-4 pb-4 text-sm sm:px-5 sm:pb-5">
        <p className="text-[var(--text-secondary)]" role="status">
          {status === 'loading'
            ? 'Loading saved public sources…'
            : 'Public source check only. Notice text is never sent to Olostep.'}
          {status === 'fallback' && ' Showing saved references because the snapshot did not load.'}
        </p>
        <div className="space-y-1 rounded-xl border border-amber-400 bg-[#fffbeb] p-3 text-[#451a03] dark:border-amber-700 dark:bg-[#451a03] dark:text-[#fef3c7]">
          <p className="font-bold">{config.bannerTitle}</p>
          {noticeKey === 'asmt10' && <p>{getComparison(snapshot)}</p>}
          <p>{config.bannerDetail}</p>
        </div>
        <EvidenceSources config={config} snapshot={snapshot} />
        {config.footnoteLinkUrl && config.footnoteLinkLabel && (
          <p className="text-xs text-[var(--text-secondary)]">
            {config.footnotePrefix}
            <a
              href={config.footnoteLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={sourceLink}
            >
              {config.footnoteLinkLabel}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            {config.footnoteSuffix}
          </p>
        )}
        <p className="text-xs text-[var(--text-secondary)]">
          A fetch date shows when the public text was collected. It does not verify which version of
          the law applies to your notice. This panel does not change any amount or deadline.
        </p>
      </div>
    </details>
  )
}
