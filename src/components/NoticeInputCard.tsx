'use client'

import React from 'react'
import { NoticeFilePicker } from '@/features/scan/NoticeFilePicker'
import { NoticeReview } from '@/features/scan/NoticeReview'
import type { ScanUpload } from '@/features/scan/useScanUpload'

function UploadSuccessBanner({
  uploadedFile,
  onClearUpload,
}: {
  uploadedFile: { name: string; chars: number }
  onClearUpload: () => void
}) {
  return (
    <div
      className="mb-3 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/70 dark:border-indigo-800/60 dark:bg-indigo-950/40 px-3.5 py-2 text-xs text-indigo-900 dark:text-indigo-200 shadow-xs transition-all duration-200"
      data-testid="upload-success-pill"
    >
      <div className="flex items-center gap-2 font-medium truncate">
        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white text-[10px] font-bold">
          ✓
        </span>
        <span className="truncate">
          Extracted from <strong className="font-semibold">{uploadedFile.name}</strong> (
          {uploadedFile.chars.toLocaleString('en-IN')} chars)
        </span>
      </div>
      <div className="flex items-center gap-3 shrink-0 ml-2">
        <button
          type="button"
          onClick={onClearUpload}
          className="text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 text-xs cursor-pointer"
        >
          Clear
        </button>
      </div>
    </div>
  )
}

function NoticeActionBar({
  language,
  onLanguageChange,
  onAnalyze,
  loading,
  disabled,
}: {
  language: 'en' | 'hi' | 'bn'
  onLanguageChange: (v: 'en' | 'hi' | 'bn') => void
  onAnalyze: () => void
  loading: boolean
  disabled: boolean
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-2">
        <label
          htmlFor="language-select"
          className="text-xs font-semibold text-[var(--text-secondary)]"
        >
          Response language:
        </label>
        <select
          id="language-select"
          value={language}
          onChange={e => onLanguageChange(e.target.value as 'en' | 'hi' | 'bn')}
          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-xs focus:outline-none focus:border-[var(--primary-action)]"
          data-testid="language-select"
        >
          <option value="en">English</option>
          <option value="hi">हिन्दी (Hindi)</option>
          <option value="bn">বাংলা (Bengali)</option>
        </select>
      </div>

      <button
        type="button"
        onClick={onAnalyze}
        disabled={disabled}
        className="group w-full sm:w-auto flex items-center justify-center gap-1.5 rounded-xl bg-[var(--primary-action)] hover:bg-[var(--primary-hover)] text-white shadow-md shadow-indigo-200/50 dark:shadow-indigo-950/50 px-6 py-2.5 text-xs font-bold transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
        data-testid="analyze-notice-btn"
      >
        <span>{loading ? 'Analyzing notice…' : 'Analyze GST notice'}</span>
        <span className="inline-block transition-transform duration-150 group-hover:translate-x-[3px]">
          →
        </span>
      </button>
    </div>
  )
}

function PrivacyNoticeFooter() {
  return (
    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-secondary)]">
      <span className="flex items-center gap-1.5">
        <svg
          className="h-3.5 w-3.5 text-[var(--text-subtle)] shrink-0"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        Files are read on your device. Only the text approved in privacy review is sent for
        analysis; AI providers are used only when you enable them.
      </span>
      <a href="/trust" className="text-[var(--color-primary)] hover:underline font-medium">
        Privacy Policy &amp; Architecture →
      </a>
    </div>
  )
}

function NoticeCardHeader({
  noticeLength,
  scan,
  language,
  loading,
}: {
  noticeLength: number
  scan: ScanUpload
  language: 'en' | 'hi' | 'bn'
  loading: boolean
}) {
  return (
    <div className="space-y-3 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="notice-input"
          className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]"
        >
          Paste Notice Text or Upload File
        </label>
        <span className="text-xs font-medium tabular-nums text-[var(--text-secondary)]">
          {noticeLength.toLocaleString('en-IN')} / 25,000 chars
        </span>
      </div>
      <NoticeFilePicker locale={language} upload={scan} disabled={loading} />
    </div>
  )
}

function IntakeDropZone({
  children,
  loading,
  onFile,
}: {
  children: React.ReactNode
  loading: boolean
  onFile: (file: File) => void
}) {
  const [isDragging, setIsDragging] = React.useState(false)
  return (
    <div
      onDragOver={e => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setIsDragging(true)
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragging(false)
      }}
      onDrop={e => {
        const file = e.dataTransfer.files.item(0)
        if (!file) return
        e.preventDefault()
        setIsDragging(false)
        if (!loading) onFile(file)
      }}
      className={`relative overflow-hidden rounded-2xl border bg-[var(--surface)] p-5 transition-all ${
        isDragging
          ? 'ring-2 ring-violet-500/80 bg-violet-50/20 dark:bg-violet-950/20 border-violet-400'
          : ''
      }`}
      style={{
        borderColor: isDragging ? '#8b5cf6' : 'var(--border-subtle)',
        boxShadow: 'var(--receipt-shadow)',
      }}
    >
      {children}
    </div>
  )
}

export function NoticeInputCard({
  noticeText,
  setNoticeText,
  uploadedFile,
  onClearUpload,
  scan,
  language,
  onLanguageChange,
  onAnalyze,
  loading,
  error,
}: {
  noticeText: string
  setNoticeText: (v: string, edit: InputEvent) => void
  uploadedFile: { name: string; chars: number } | null
  onClearUpload: () => void
  scan: ScanUpload
  language: 'en' | 'hi' | 'bn'
  onLanguageChange: (v: 'en' | 'hi' | 'bn') => void
  onAnalyze: () => void
  loading: boolean
  error: string | null
}) {
  return (
    <IntakeDropZone loading={loading} onFile={scan.start}>
      <NoticeCardHeader
        noticeLength={noticeText.length}
        scan={scan}
        language={language}
        loading={loading}
      />

      {uploadedFile && (
        <UploadSuccessBanner uploadedFile={uploadedFile} onClearUpload={onClearUpload} />
      )}

      {scan.document && (
        <NoticeReview
          key={scan.filename}
          upload={{ ...scan, document: scan.document }}
          locale={language}
        />
      )}
      {!scan.filename && (
        <textarea
          id="notice-input"
          rows={7}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 font-mono text-xs text-[var(--text-primary)] placeholder-[var(--text-subtle)] focus:bg-[var(--surface)] focus:border-[var(--primary-action)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-subtle)]"
          placeholder="Paste notice text (e.g. FORM GST ASMT-10, DRC-01, GSTR-3A) or upload a PDF or photo above..."
          value={noticeText}
          onChange={e => setNoticeText(e.target.value, e.nativeEvent as InputEvent)}
          data-testid="notice-input-textarea"
        />
      )}

      {error && (
        <div
          className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
          data-testid="error-banner"
        >
          {error}
        </div>
      )}

      {!scan.filename && (
        <NoticeActionBar
          language={language}
          onLanguageChange={onLanguageChange}
          onAnalyze={onAnalyze}
          loading={loading}
          disabled={loading || noticeText.trim().length === 0}
        />
      )}

      <PrivacyNoticeFooter />
    </IntakeDropZone>
  )
}
