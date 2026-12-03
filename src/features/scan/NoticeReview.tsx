'use client'

import { useMemo, useState } from 'react'
import { MAX_NOTICE_CHARS, pageText, type ScanDocument, type ScanLanguage } from './model'
import { collectFields, FIELD_KEYS, reviewedPages, reviewFlags, type Occurrence } from './review'
import { copyFor, fieldLabel } from './strings'
import { SourcePreview } from './SourcePreview'
import { scanControl, scanInput } from './NoticeFilePicker'
import type { ScanUpload } from './useScanUpload'

type Flags = ReturnType<typeof reviewFlags>
type Review = ScanUpload & { document: ScanDocument }

function FieldEditor({
  hit,
  flagged,
  upload,
  locale,
  onView,
}: {
  hit: Occurrence
  flagged: boolean
  upload: ScanUpload
  locale: ScanLanguage
  onView: (hit: Occurrence) => void
}) {
  const c = copyFor(locale)
  const replacement = upload.edits.replacements[hit.id]
  const inputId = 'scan-field-' + hit.id
  const value = replacement ?? hit.value
  const multiline = ['allegation', 'action', 'documents'].includes(hit.field)
  return (
    <div className="min-w-0 space-y-2 rounded-lg border border-[var(--border-subtle)] p-3">
      <label htmlFor={inputId} className="block text-sm font-semibold">
        {fieldLabel(locale, hit.field)}
      </label>
      <p id={inputId + '-source'} className="break-words text-xs text-[var(--text-secondary)]">
        <strong>
          {flagged ? c.check : c.matched} · {c.page} {hit.page}
        </strong>
        {' · '}
        {hit.excerpt}
      </p>
      {multiline ? (
        <textarea
          id={inputId}
          value={value}
          onChange={e => upload.correct(hit.id, e.target.value)}
          aria-describedby={inputId + '-source'}
          rows={3}
          className={scanInput}
          maxLength={1600}
        />
      ) : (
        <input
          id={inputId}
          value={value}
          onChange={e => upload.correct(hit.id, e.target.value)}
          aria-describedby={inputId + '-source'}
          className={scanInput}
          maxLength={230}
        />
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <button type="button" onClick={() => onView(hit)} className={scanControl}>
          {c.view}
        </button>
        <button type="button" onClick={() => upload.correct(hit.id, '')} className={scanControl}>
          {c.notStated}
        </button>
        {replacement !== undefined && <span>{replacement.trim() ? c.corrected : c.notStated}</span>}
      </div>
    </div>
  )
}

function ReviewAlerts({
  locale,
  flags,
  upload,
}: {
  locale: ScanLanguage
  flags: Flags
  upload: ScanUpload
}) {
  const c = copyFor(locale)
  const alerts = [
    flags.conflicts.length > 0 &&
      c.conflict + ': ' + flags.conflicts.map(f => fieldLabel(locale, f)).join(', '),
    flags.ambiguous.length > 0 &&
      c.ambiguous + ': ' + flags.ambiguous.map(f => fieldLabel(locale, f)).join(', '),
    flags.invalidAmount.length > 0 &&
      c.amount + ': ' + flags.invalidAmount.map(f => fieldLabel(locale, f)).join(', '),
    flags.totalsDiffer && c.sum,
    flags.missingReceipt && c.receipt,
    flags.lowConfidence && c.lowConfidence,
    flags.unreadable.length > 0 &&
      c.noText + ' (' + c.page + ': ' + flags.unreadable.join(', ') + ')',
  ].filter(Boolean)
  if (!alerts.length) return null
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
      <ul className="ml-4 list-disc space-y-1" data-testid="scan-review-alerts">
        {alerts.map(alert => (
          <li key={String(alert)}>{alert}</li>
        ))}
      </ul>
      <label className="mt-2 flex items-start gap-2">
        <input
          type="checkbox"
          checked={upload.accepted}
          onChange={e => upload.setAccepted(e.target.checked)}
          className="mt-1"
        />
        {c.acknowledge}
      </label>
    </div>
  )
}

function FullText({ upload, locale }: { upload: Review; locale: ScanLanguage }) {
  const c = copyFor(locale)
  const pages = useMemo(
    () => reviewedPages(upload.document, upload.edits),
    [upload.document, upload.edits]
  )
  return (
    <details className="rounded-xl border border-[var(--border-subtle)] p-3">
      <summary className="cursor-pointer font-semibold">{c.allText}</summary>
      {upload.document.pages.map((p, index) => (
        <div key={p.number} className="mt-3 space-y-2">
          <label className="block text-sm font-semibold" htmlFor={'scan-full-' + p.number}>
            {c.page} {p.number}
          </label>
          <textarea
            id={'scan-full-' + p.number}
            value={pages[index]}
            onChange={e => upload.correctPage(p.number, e.target.value)}
            rows={6}
            maxLength={MAX_NOTICE_CHARS * 2}
            className={scanInput + ' font-mono'}
          />
          <details>
            <summary className="cursor-pointer text-xs">{c.original}</summary>
            <pre className="whitespace-pre-wrap break-words text-xs">{pageText(p)}</pre>
          </details>
        </div>
      ))}
    </details>
  )
}

export function NoticeReview({ upload, locale }: { upload: Review; locale: ScanLanguage }) {
  const c = copyFor(locale)
  const [pageNumber, setPageNumber] = useState(1)
  const [highlight, setHighlight] = useState<Occurrence>()
  const { document: doc, edits, progress } = upload
  const fields = useMemo(
    () =>
      collectFields(doc, edits.pages).sort(
        (a, b) => FIELD_KEYS.indexOf(a.field) - FIELD_KEYS.indexOf(b.field) || a.page - b.page
      ),
    [doc, edits.pages]
  )
  const flags = useMemo(() => reviewFlags(doc, edits), [doc, edits])
  const activePage = doc.pages.find(page => page.number === pageNumber) ?? doc.pages[0]
  const show = (hit: Occurrence) => {
    setPageNumber(hit.page)
    setHighlight(hit)
    window.document.getElementById('scan-source-preview')?.focus()
  }
  if (!activePage) return null
  return (
    <section
      aria-labelledby="scan-review-title"
      lang={locale}
      className="mt-4 min-w-0 space-y-3"
      data-testid="scan-review"
    >
      <header className="space-y-1">
        <h3 id="scan-review-title" className="text-lg font-semibold">
          {c.title}
        </h3>
        <p className="text-sm text-[var(--text-secondary)]">
          {c.instruction} {c.layout}
        </p>
      </header>
      {!upload.canUseDigital && (
        <p
          role="status"
          className="rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
          data-testid="scan-analysis-blocked"
        >
          {c.gated}
        </p>
      )}
      <ReviewAlerts locale={locale} flags={flags} upload={upload} />
      <div className="grid min-w-0 items-start gap-3 md:grid-cols-2">
        <SourcePreview
          pages={doc.pages}
          page={activePage}
          busy={!!progress}
          locale={locale}
          highlight={highlight}
          onPage={n => {
            setHighlight(undefined)
            setPageNumber(n)
          }}
          onReread={() => {
            setHighlight(undefined)
            upload.reread(activePage.number)
          }}
          onRotate={
            doc.kind !== 'pdf'
              ? () => {
                  setHighlight(undefined)
                  upload.reread(undefined, true)
                }
              : undefined
          }
        />
        <FieldList fields={fields} flags={flags} upload={upload} locale={locale} show={show} />
      </div>
      <FullText upload={upload} locale={locale} />
      <AnalysisAvailability upload={upload} flags={flags} locale={locale} />
    </section>
  )
}

function AnalysisAvailability({
  upload,
  flags,
  locale,
}: {
  upload: Review
  flags: Flags
  locale: ScanLanguage
}) {
  const c = copyFor(locale)
  return (
    <>
      {upload.text.length > MAX_NOTICE_CHARS && (
        <p role="status" className="text-sm">
          {c.long}
        </p>
      )}
      {upload.canUseDigital ? (
        <div className="space-y-2">
          <p className="text-sm">{c.digitalHelp}</p>
          <button
            type="button"
            onClick={upload.useDigitalText}
            className={scanControl}
            disabled={
              !upload.accepted &&
              (flags.ambiguous.length > 0 ||
                flags.conflicts.length > 0 ||
                flags.invalidAmount.length > 0 ||
                flags.totalsDiffer ||
                flags.missingReceipt)
            }
          >
            {c.useDigital}
          </button>
        </div>
      ) : null}
    </>
  )
}

function FieldList({
  fields,
  flags,
  upload,
  locale,
  show,
}: {
  fields: Occurrence[]
  flags: Flags
  upload: Review
  locale: ScanLanguage
  show: (hit: Occurrence) => void
}) {
  const c = copyFor(locale)
  const missing = FIELD_KEYS.filter(field => !fields.some(f => f.field === field))
  const flaggedFields = new Set([...flags.conflicts, ...flags.ambiguous, ...flags.invalidAmount])
  return (
    <div className="min-w-0 space-y-2">
      {fields.slice(0, 80).map(hit => (
        <FieldEditor
          key={hit.id}
          hit={hit}
          upload={upload}
          locale={locale}
          flagged={hit.lowConfidence || flaggedFields.has(hit.field)}
          onView={show}
        />
      ))}
      {missing.length > 0 && (
        <p className="text-xs text-[var(--text-secondary)]">
          <strong>{c.missing}:</strong> {missing.map(field => fieldLabel(locale, field)).join(', ')}
        </p>
      )}
    </div>
  )
}
