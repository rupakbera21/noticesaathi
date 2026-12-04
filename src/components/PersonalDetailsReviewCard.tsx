'use client'

import React from 'react'
import { applyPersonalDetailsMask, PersonalDetailsReview } from '@/domain/exportSummary'

interface PersonalDetailsReviewCardProps {
  details: PersonalDetailsReview
  isReceiptBased: boolean
  confirmed: boolean
  onChange: (next: PersonalDetailsReview) => void
  onConfirmChange: (checked: boolean) => void
}

interface FieldDef {
  key: keyof Omit<PersonalDetailsReview, 'maskSensitiveFields'>
  label: string
  placeholder: string
  testId: string
  hint?: string
}

function buildFields(isReceiptBased: boolean): FieldDef[] {
  return [
    {
      key: 'taxpayerTradeName',
      label: 'Taxpayer / Trade Name',
      placeholder: 'e.g. M/s Apex Synthetic Supplies',
      testId: 'review-trade-name-input',
    },
    {
      key: 'taxpayerGstin',
      label: 'Taxpayer GSTIN',
      placeholder: '15-character GSTIN',
      testId: 'review-gstin-input',
    },
    {
      key: 'noticeReferenceNumber',
      label: 'Notice DIN / Reference No.',
      placeholder: 'DIN or Notice Reference',
      testId: 'review-ref-input',
    },
    {
      key: 'issuingAuthority',
      label: 'Issuing Authority',
      placeholder: 'Proper Officer / Jurisdiction',
      testId: 'review-authority-input',
    },
    {
      key: 'noticeDate',
      label: 'Notice Date',
      placeholder: 'YYYY-MM-DD or DD/MM/YYYY',
      testId: 'review-notice-date-input',
    },
    {
      key: 'serviceDate',
      label: 'Date of Receipt / Service',
      placeholder: 'YYYY-MM-DD or DD/MM/YYYY',
      testId: 'review-service-date-input',
      hint: isReceiptBased ? 'Needed to calculate receipt-based reply window' : undefined,
    },
    {
      key: 'taxPeriod',
      label: 'Tax Period',
      placeholder: 'e.g. FY 2023-24',
      testId: 'review-tax-period-input',
    },
  ]
}

function PersonalDetailsCheckboxes({
  details,
  confirmed,
  onToggleMask,
  onConfirmChange,
}: {
  details: PersonalDetailsReview
  confirmed: boolean
  onToggleMask: (checked: boolean) => void
  onConfirmChange: (checked: boolean) => void
}) {
  const maskedPreview = applyPersonalDetailsMask(details)
  return (
    <>
      <label className="flex items-start gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
        <input
          type="checkbox"
          checked={details.maskSensitiveFields}
          onChange={e => onToggleMask(e.target.checked)}
          className="mt-0.5"
          data-testid="mask-personal-details-checkbox"
        />
        <span>
          Mask sensitive identifiers (GSTIN, Trade Name, DIN/Ref) in downloaded summary
          {details.maskSensitiveFields && (
            <span className="ml-1 font-mono text-[11px] text-[var(--text-primary)]">
              ({maskedPreview.taxpayerGstin || 'no GSTIN'})
            </span>
          )}
        </span>
      </label>

      <label
        className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs font-semibold cursor-pointer transition-colors ${
          confirmed
            ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-200'
            : 'border-amber-300 bg-amber-50/80 text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200'
        }`}
      >
        <input
          type="checkbox"
          checked={confirmed}
          onChange={e => onConfirmChange(e.target.checked)}
          className="mt-0.5"
          data-testid="confirm-personal-details-checkbox"
        />
        <span>
          I have reviewed the personal details above and confirm they are ready to include in the
          download.
        </span>
      </label>
    </>
  )
}

export function PersonalDetailsReviewCard({
  details,
  isReceiptBased,
  confirmed,
  onChange,
  onConfirmChange,
}: PersonalDetailsReviewCardProps) {
  const fields = buildFields(isReceiptBased)

  const updateField = (key: FieldDef['key'], value: string) => {
    onChange({ ...details, [key]: value })
    if (confirmed) onConfirmChange(false)
  }

  return (
    <section
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-4 space-y-3"
      data-testid="personal-details-review-card"
    >
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--color-primary)]">
          Step 1: Review Personal Details Before Downloading
        </h4>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Verify or correct taxpayer identifiers extracted from the notice. Nothing is stored on our
          servers.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map(f => (
          <div key={f.key}>
            <label
              htmlFor={f.testId}
              className="block text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              {f.label}
            </label>
            <input
              id={f.testId}
              type="text"
              value={details[f.key]}
              placeholder={f.placeholder}
              onChange={e => updateField(f.key, e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--primary-action)] focus:outline-none"
              data-testid={f.testId}
            />
            {f.hint && !details[f.key].trim() && (
              <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300">{f.hint}</p>
            )}
          </div>
        ))}
      </div>

      <PersonalDetailsCheckboxes
        details={details}
        confirmed={confirmed}
        onToggleMask={checked => {
          onChange({ ...details, maskSensitiveFields: checked })
          if (confirmed) onConfirmChange(false)
        }}
        onConfirmChange={onConfirmChange}
      />
    </section>
  )
}
