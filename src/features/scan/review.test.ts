/** @jest-environment node */
import {
  collectFields,
  emptyReview,
  readAmount,
  reviewFlags,
  reviewedText,
  setPageText,
  ambiguousDate,
} from './review'
import type { ScanDocument } from './model'

const draft: ScanDocument = {
  name: 'synthetic.pdf',
  kind: 'pdf',
  pages: [
    {
      number: 1,
      mode: 'ocr',
      lines: [
        { text: 'FORM GST ASMT-10', confidence: 99 },
        {
          text: 'Notice date: 08/04/2025',
          confidence: 74,
          box: { x: 0.1, y: 0.3, w: 0.3, h: 0.03 },
        },
        { text: 'Tax demand: Rs 42,000.50' },
        { text: 'Interest: Rs 300.00; Penalty: Rs 50.00' },
        { text: 'Reply within 30 days of receipt.' },
        { text: 'Allegation: mismatch in the synthetic return.' },
        { text: 'Requested documents: synthetic purchase ledger.' },
        { text: 'Total stated demand: Rs 42,000' },
      ],
    },
    {
      number: 2,
      mode: 'digital',
      lines: [{ text: 'Tax demand: Rs 42,002.50' }, { text: 'Section 61 and Rule 99' }],
    },
  ],
}

test('finds key fields without inventing a receipt date or deadline', () => {
  const all = collectFields(draft)
  expect(all.find(f => f.field === 'issue')).toMatchObject({
    value: '08/04/2025',
    page: 1,
    excerpt: 'Notice date: 08/04/2025',
    lowConfidence: true,
    box: { x: 0.1 },
  })
  expect(all.filter(f => f.field === 'tax').map(f => f.page)).toEqual([1, 2])
  expect(all.filter(f => f.field === 'citation').map(f => f.value)).toEqual([
    'Section 61',
    'Rule 99',
  ])
  expect(all.some(f => f.field === 'allegation')).toBe(true)
  expect(all.some(f => f.field === 'documents')).toBe(true)
  expect(all.some(f => f.field === 'receipt' || f.field === 'deadline')).toBe(false)
  expect(reviewFlags(draft, emptyReview())).toMatchObject({
    ambiguous: ['issue'],
    missingReceipt: true,
    conflicts: ['tax'],
    lowConfidence: true,
  })
})

test('edits source spans, not an appended instruction, without overwriting the original', () => {
  const hits = collectFields(draft)
  const onPageOne = hits.find(f => f.field === 'tax' && f.page === 1)!
  const onPageTwo = hits.find(f => f.field === 'tax' && f.page === 2)!
  const interest = hits.find(f => f.field === 'interest')!
  const penalty = hits.find(f => f.field === 'penalty')!
  const edits = {
    pages: {},
    replacements: {
      [onPageOne.id]: 'Rs 42,001.50',
      [onPageTwo.id]: '',
      [interest.id]: '₹3,000.00',
      [penalty.id]: 'Rs 49.00',
    },
  }
  const payload = reviewedText(draft, edits)
  expect(payload).toContain('Tax demand: Rs 42,001.50')
  expect(payload).not.toContain('Rs 42,000.50')
  expect(payload).toContain('Interest: ₹3,000.00; Penalty: Rs 49.00')
  expect(payload).toContain('Tax demand: [Not stated]')
  expect(payload).toContain('Allegation: mismatch in the synthetic return.')
  expect(collectFields(draft).find(f => f.id === onPageOne.id)?.value).toBe('Rs 42,000.50')
  expect(reviewFlags(draft, edits).totalsDiffer).toBe(true)
  const next = setPageText(draft, edits, 1, 'Tax demand: Rs 8,000\nNotice date: 18/08/2025')
  expect(next.replacements).toEqual({ [onPageTwo.id]: '' })
  expect(reviewedText(draft, next)).toContain('Tax demand: Rs 8,000')
  expect(reviewFlags(draft, next).ambiguous).toEqual([])
})

test('handles Indian grouping and Indic digits without changing source text', () => {
  expect(readAmount('₹ १,२३,४५६.७०')).toBe(12345670)
  expect(readAmount('INR ৪২,০০০.৫০')).toBe(4200050)
  expect(readAmount('42,00,0')).toBeNull()
  expect(ambiguousDate('০৮/০৪/২০২৫')).toBe(true)
  expect(ambiguousDate('२०२५-०४-०८')).toBe(false)
  const bd: ScanDocument = {
    name: 'synthetic.png',
    kind: 'png',
    pages: [
      {
        number: 1,
        mode: 'ocr',
        lines: [{ text: 'মোট দাবি: ৪২,৩০০.৫০' }, { text: 'জারির তারিখ: ১৮/০৮/২০২৫' }],
      },
    ],
  }
  expect(collectFields(bd).map(f => f.field)).toEqual(['total', 'issue'])
})

test('does not read a section number as interest', () => {
  const document = {
    ...draft,
    pages: [
      {
        number: 1,
        mode: 'digital' as const,
        lines: [
          { text: 'Interest under Section 50A(1)' },
          { text: 'Interest under Section 50: Rs 300.00' },
          { text: 'Interest: Rs 300.00' },
        ],
      },
    ],
  }
  expect(
    collectFields(document)
      .filter(f => f.field === 'interest')
      .map(f => f.value)
  ).toEqual(['Rs 300.00', 'Rs 300.00'])
})
