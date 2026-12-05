'use client'

import React from 'react'
import { createPortal } from 'react-dom'
import { HighlightedNotice } from './HighlightedNotice'
import { ManualMask, PayloadPreview, secondaryButton } from './ReviewSections'
import { createCase, payloadProblem, ReviewedCase } from './session'
import { COPY, Language } from './strings'
import { ReviewChoices } from './types'
import { useDialogFocus } from './useDialogFocus'
import { useReview } from './useReview'

interface Props {
  source: string
  processing?: 'rules' | 'providers'
  purpose?: 'notice' | 'notes'
  reservedTokens?: readonly string[]
  language: Language
  choices: ReviewChoices
  onChoices: (next: ReviewChoices) => void
  onCancel: () => void
  onConfirm: (reviewed: ReviewedCase) => void
}

const purposeCopy = {
  en: {
    title: 'Review notes before sending',
    confirm: 'Use reviewed notes',
    preview: 'What will be sent',
    rules:
      'Only this approved text and your language are sent to our server. AI processing remains off.',
    notes: 'Only the reviewed notes and masked notice are sent to prepare the draft.',
  },
  hi: {
    title: 'भेजने से पहले टिप्पणियाँ जाँचें',
    confirm: 'समीक्षित टिप्पणियाँ इस्तेमाल करें',
    preview: 'क्या भेजा जाएगा',
    rules: 'केवल स्वीकृत पाठ और भाषा हमारे सर्वर पर भेजे जाते हैं। AI बंद है।',
    notes: 'ड्राफ्ट के लिए केवल समीक्षित टिप्पणियाँ और मास्क किया नोटिस भेजे जाते हैं।',
  },
  bn: {
    title: 'পাঠানোর আগে মন্তব্য পর্যালোচনা করুন',
    confirm: 'পর্যালোচিত মন্তব্য ব্যবহার করুন',
    preview: 'যা পাঠানো হবে',
    rules: 'শুধু অনুমোদিত পাঠ ও ভাষা আমাদের সার্ভারে পাঠানো হয়। AI বন্ধ রয়েছে।',
    notes: 'খসড়ার জন্য শুধু পর্যালোচিত মন্তব্য ও মাস্ক করা নোটিস পাঠানো হয়।',
  },
}
function reviewCopy(props: Props) {
  const extra = purposeCopy[props.language]
  const copy = { ...COPY[props.language], previewTitle: extra.preview }
  if (props.purpose === 'notes')
    return {
      ...copy,
      title: extra.title,
      analyze: extra.confirm,
      analyzeMasked: extra.confirm,
      previewHelp: extra.notes,
    }
  return props.processing === 'providers' ? copy : { ...copy, previewHelp: extra.rules }
}

function reviewProblem(props: Props, text: string, mapping: ReviewedCase['mapping']) {
  if (props.purpose === 'notes') return text.length > 2000 ? 'long' : null
  return payloadProblem(text, mapping)
}

function validationMessage(
  purpose: Props['purpose'],
  problem: 'short' | 'long',
  copy: ReturnType<typeof reviewCopy>
) {
  if (purpose === 'notes') return copy.notesTooLong
  return problem === 'short' ? copy.tooShort : copy.tooLong
}

function ReviewBody({ props }: { props: Props }) {
  const { source, language, choices } = props
  const copy = reviewCopy(props)
  const { noticeRef, ...review } = useReview(source, choices, props.onChoices, props.reservedTokens)
  const { result } = review
  const problem = reviewProblem(props, result.maskedText, result.mapping)
  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondaryButton} onClick={review.maskAll}>
            {copy.maskAll}
          </button>
          <button type="button" className={secondaryButton} onClick={review.revealAll}>
            {copy.revealAll}
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={review.selection.length < 2}
            // Keeps the text selection alive while the button is pressed.
            onMouseDown={e => e.preventDefault()}
            onClick={review.hideSelection}
            data-testid="privacy-hide-selection"
          >
            {copy.hideSelection}
          </button>
        </div>
        {result.spans.length === 0 && <p className="text-xs">{copy.none}</p>}
        <HighlightedNotice
          ref={noticeRef}
          source={source}
          spans={result.spans}
          copy={copy}
          onToggle={review.toggle}
        />
        <ManualMask
          copy={copy}
          phrases={choices.phrases}
          onAdd={review.addPhrase}
          onRemove={review.removePhrase}
        />
        <PayloadPreview
          copy={copy}
          text={result.maskedText}
          hiddenCount={result.hiddenCount}
          language={language}
        />
      </div>
      <div className="space-y-2 border-t border-[var(--border-subtle)] px-4 py-3 sm:px-6">
        {problem && (
          <p role="alert" className="text-xs font-semibold text-red-800 dark:text-red-300">
            {validationMessage(props.purpose, problem, copy)}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className={secondaryButton}
            onClick={props.onCancel}
            data-testid="privacy-back"
          >
            {copy.back}
          </button>
          <button
            type="button"
            disabled={problem !== null}
            onClick={() => props.onConfirm(createCase(source, choices, result))}
            className="min-h-11 rounded-xl bg-[var(--primary-action)] px-5 py-2.5 text-xs font-bold text-white hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-40"
            data-testid="privacy-confirm"
          >
            {result.hiddenCount > 0 ? copy.analyzeMasked : copy.analyze}
          </button>
        </div>
      </div>
    </>
  )
}

export function PrivacyReviewDialog(props: Props) {
  const ref = useDialogFocus(props.onCancel)
  const copy = reviewCopy(props)
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 sm:p-4">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-title"
        aria-describedby="privacy-intro"
        tabIndex={-1}
        lang={props.language}
        data-testid="privacy-dialog"
        className="flex h-dvh w-full flex-col border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-primary)] shadow-2xl outline-none sm:h-auto sm:max-h-[92vh] sm:max-w-3xl sm:rounded-2xl sm:border"
      >
        <div className="max-h-[38vh] shrink-0 space-y-1.5 overflow-y-auto border-b border-[var(--border-subtle)] px-4 py-3 sm:px-6 sm:py-4">
          <h2 id="privacy-title" className="text-base font-bold sm:text-lg">
            {copy.title}
          </h2>
          <div id="privacy-intro" className="space-y-1 text-xs text-[var(--text-secondary)]">
            <p>{copy.support}</p>
            <p>{copy.keep}</p>
            <p className="font-semibold">{copy.limits}</p>
          </div>
        </div>
        <ReviewBody props={props} />
      </div>
    </div>,
    document.body
  )
}
