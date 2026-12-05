'use client'

import React, { useState, useRef } from 'react'
import { BeginUpload, uploadNotice } from './uploadNotice'

export function NoticeUploadZone({
  onTextExtracted,
  onError,
  beginUpload,
}: {
  onTextExtracted: (text: string, filename: string, charCount: number) => void
  onError: (err: string) => void
  beginUpload: BeginUpload
}) {
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function handleFile(file: File) {
    setUploading(true)
    await uploadNotice(file, beginUpload, onTextExtracted, onError)
    setUploading(false)
  }

  return (
    <div className="flex items-center gap-2">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt,application/pdf,text/plain"
        className="hidden"
        onChange={e => {
          const f = e.target.files?.[0]
          if (f) handleFile(f)
          e.target.value = ''
        }}
        data-testid="pdf-file-input"
      />
      <button
        type="button"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
        className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/80 px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-xs hover:bg-indigo-100 hover:border-indigo-300 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/60 transition-all active:scale-95 disabled:opacity-50"
        aria-describedby="upload-privacy-note"
        data-testid="upload-pdf-btn"
      >
        <span>{uploading ? '⏳ Reading...' : '📄 Upload PDF / TXT'}</span>
      </button>
    </div>
  )
}
