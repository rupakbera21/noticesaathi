'use client'

import { useEffect, useRef, useState } from 'react'
import type { ScanLanguage, SourcePage } from './model'
import type { Occurrence } from './review'
import { copyFor } from './strings'
import { scanControl, scanInput } from './NoticeFilePicker'

export function SourcePreview({
  pages,
  page,
  highlight,
  onPage,
  onReread,
  onRotate,
  busy,
  locale,
}: {
  pages: SourcePage[]
  page: SourcePage
  highlight: Occurrence | undefined
  onPage: (page: number) => void
  onReread: () => void
  onRotate?: () => void
  busy: boolean
  locale: ScanLanguage
}) {
  const c = copyFor(locale)
  const [zoom, setZoom] = useState(100)
  return (
    <section
      className="min-w-0 space-y-3 rounded-xl border border-[var(--border-subtle)] p-3"
      aria-labelledby="scan-source-title"
      id="scan-source-preview"
      tabIndex={-1}
    >
      <h4 className="font-semibold" id="scan-source-title">
        {c.source}
      </h4>
      <div className="flex flex-wrap gap-2">
        <label className="text-xs">
          {c.page}
          <select
            value={page.number}
            onChange={e => onPage(Number(e.target.value))}
            className={scanInput}
          >
            {pages.map(p => (
              <option key={p.number} value={p.number}>
                {p.number} / {pages.length}
              </option>
            ))}
          </select>
        </label>
        {page.preview && (
          <label className="text-xs">
            {c.zoom}
            <select
              value={zoom}
              onChange={e => setZoom(Number(e.target.value))}
              className={scanInput}
            >
              {[100, 150, 200, 250].map(p => (
                <option key={p} value={p}>
                  {p}%
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <PageImage page={page} locale={locale} highlight={highlight} zoom={zoom} />
      <button type="button" onClick={onRotate ?? onReread} disabled={busy} className={scanControl}>
        {onRotate ? c.rotate : c.scanPage}
      </button>
    </section>
  )
}

function PageImage({
  page,
  locale,
  highlight,
  zoom,
}: {
  page: SourcePage
  locale: ScanLanguage
  highlight?: Occurrence
  zoom: number
}) {
  const c = copyFor(locale)
  const imageRef = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const box = highlight?.page === page.number ? highlight.box : undefined
  useEffect(() => {
    if (!box || !viewport.current || !imageRef.current) return
    const holder = viewport.current
    const image = imageRef.current
    holder.scrollTo({
      left: Math.max(0, (box.x + box.w / 2) * image.offsetWidth - holder.clientWidth / 2),
      top: Math.max(0, (box.y + box.h / 2) * image.offsetHeight - holder.clientHeight / 2),
    })
  }, [box, zoom])
  return (
    <>
      {page.preview && (
        <div
          ref={viewport}
          className="max-h-[34rem] overflow-auto rounded-md border border-[var(--border-subtle)]"
        >
          <div ref={imageRef} className="relative" style={{ width: zoom + '%' }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- local revocable blob, not a server image */}
            <img
              src={page.preview}
              alt={c.page + ' ' + page.number}
              className="block h-auto w-full max-w-none"
            />
            {box && (
              <div
                data-testid="scan-source-highlight"
                aria-hidden="true"
                className="pointer-events-none absolute rounded-sm border border-indigo-500/80 bg-indigo-500/15"
                style={{
                  left: box.x * 100 + '%',
                  top: box.y * 100 + '%',
                  width: box.w * 100 + '%',
                  height: box.h * 100 + '%',
                }}
              />
            )}
          </div>
        </div>
      )}
      {(!page.preview || (highlight && !box)) && (
        <p className="text-xs text-[var(--text-secondary)]">{c.noBox}</p>
      )}
      {highlight && <p className="break-words text-sm">{highlight.excerpt}</p>}
    </>
  )
}
