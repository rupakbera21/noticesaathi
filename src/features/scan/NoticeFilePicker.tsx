'use client'

import { useRef } from 'react'
import type { ScanLanguage } from './model'
import { copyFor, errorLabel } from './strings'
import type { ScanUpload } from './useScanUpload'

export const scanControl =
  'rounded-lg border border-indigo-200 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-50 dark:border-indigo-700 dark:text-indigo-200 dark:hover:bg-indigo-950'
export const scanInput =
  'w-full min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-2 text-sm text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-indigo-500'

export function NoticeFilePicker({
  locale,
  upload,
  disabled,
}: {
  locale: ScanLanguage
  upload: ScanUpload
  disabled: boolean
}) {
  const c = copyFor(locale)
  const input = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const { filename, progress, reset } = upload
  const clear = () => {
    reset()
    button.current?.focus()
  }

  return (
    <div className="space-y-2" lang={locale}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={scanControl}
          disabled={disabled}
          onClick={() => input.current?.click()}
          ref={button}
          data-testid="upload-pdf-btn"
          aria-describedby="notice-upload-help"
        >
          {c.upload}
        </button>
        {filename && (
          <button type="button" className={scanControl} onClick={clear}>
            {progress ? c.cancel : c.clear}
          </button>
        )}
      </div>
      <input
        hidden
        ref={input}
        type="file"
        accept=".pdf,.jpeg,.jpg,.png,.webp,.txt,application/pdf,image/jpeg,image/png,image/webp,text/plain"
        onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file && !disabled) upload.start(file)
        }}
        data-testid="pdf-file-input"
      />
      <p id="notice-upload-help" className="text-xs text-[var(--text-secondary)]">
        {c.help} {c.privacy}
      </p>
      {filename && (
        <p
          data-testid="extraction-warning"
          className="whitespace-normal break-words text-xs text-[var(--text-secondary)]"
        >
          {c.extractionWarning}
        </p>
      )}
      <FileReadStatus locale={locale} upload={upload} />
    </div>
  )
}

function FileReadStatus({ locale, upload }: { locale: ScanLanguage; upload: ScanUpload }) {
  const c = copyFor(locale)
  const { filename, progress, error } = upload
  const status =
    progress &&
    {
      opening: c.opening,
      language: c.languageProgress,
      reading: c.reading,
      review: c.reviewStage,
    }[progress.stage]
  return (
    <>
      <div
        className="break-all text-sm text-[var(--text-secondary)]"
        role="status"
        aria-live="polite"
      >
        {filename && <strong className="font-semibold">{filename}</strong>}
        {status && (
          <span>
            {' '}
            · {status}
            {progress?.page ? ` ${progress.page}/${progress.total}` : ''}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="notice-ocr-language" className="text-xs font-semibold">
          {c.language}
        </label>
        <select
          id="notice-ocr-language"
          className={scanControl}
          value={upload.selectedLanguage}
          onChange={e => upload.setOcrLanguage(e.target.value as ScanLanguage)}
          disabled={!!progress}
        >
          <option value="en">English</option>
          <option value="hi">हिन्दी + English</option>
          <option value="bn">বাংলা + English</option>
        </select>
        {filename && !progress && (
          <button type="button" className={scanControl} onClick={() => upload.reread()}>
            {c.retry}
          </button>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-200"
          data-testid="upload-read-error"
        >
          {errorLabel(locale, error)}
        </p>
      )}
    </>
  )
}
