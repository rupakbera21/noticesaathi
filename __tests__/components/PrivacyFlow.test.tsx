import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NoticeAnalyzer } from '@/components/NoticeAnalyzer'

const GSTIN = '19ZZZZZ9999Z1Z9'
const NAME = 'Quokka Synthetic Traders'
const NOTICE = `FORM GST ASMT-10\nGSTIN: ${GSTIN}\nLegal Name: M/s ${NAME}\nContact person Nila Example\nTax: Rs 42,000`

const reply = (body: { noticeText: string }) => ({
  success: true,
  notice: {
    noticeType: 'ASMT_10_SCRUTINY',
    noticeTypeDescription: 'Scrutiny of Returns',
    issuingAuthority: 'Proper Officer',
    taxpayerGstin: /\[GSTIN_\d\]/.exec(body.noticeText)?.[0] ?? null,
    taxpayerTradeName: '[NAME_1]',
    noticeReferenceNumber: '[REFERENCE_9]',
    noticeDate: null,
    taxPeriod: null,
    sectionsCited: [],
    rulesCited: [],
    formsCited: ['ASMT-10'],
    taxDemand: 42000,
    interestDemand: 0,
    penaltyDemand: 0,
    otherDemand: 0,
    totalStatedDemand: 42000,
    documentsRequested: [],
  },
  totals: { isConsistent: true },
  escalation: { shouldEscalate: false, riskLevel: 'LOW', reasons: [], suggestedActions: [] },
  citations: [],
  explanation: 'Dear [NAME_1], your GSTIN is [GSTIN_1].',
  deadline: { formattedDate: null, remainingDays: null, isExpired: false },
})

type Call = { url: string; body: string; signal?: AbortSignal | null }
let calls: Call[]
let hold: Array<() => void>
let holding: boolean

beforeEach(() => {
  calls = []
  hold = []
  holding = false
  global.fetch = jest.fn((url: string, init?: RequestInit) => {
    const body = typeof init?.body === 'string' ? init.body : ''
    calls.push({ url, body, signal: init?.signal })
    const data = url.includes('draft-reply')
      ? { success: true, draft: draftFor(JSON.parse(body)) }
      : url.includes('parse-pdf')
        ? { success: true, text: NOTICE, charCount: NOTICE.length }
        : reply(JSON.parse(body))
    const response = { ok: true, json: () => Promise.resolve(data) }
    if (!holding) return Promise.resolve(response)
    return new Promise(resolve => hold.push(() => resolve(response)))
  }) as unknown as typeof fetch
})

function draftFor(body: { userNotes: string }) {
  return { fullReplyText: `From [NAME_1]. ${body.userNotes}`, caEscalationWarning: null }
}

const type = (text: string) =>
  fireEvent.change(screen.getByTestId('notice-input-textarea'), { target: { value: text } })
const openReview = () => fireEvent.click(screen.getByTestId('analyze-notice-btn'))
const preview = () => screen.getByTestId('privacy-preview').textContent ?? ''
const confirm = () => fireEvent.click(screen.getByTestId('privacy-confirm'))
const hidePhrase = (value: string) => {
  fireEvent.change(screen.getByTestId('privacy-phrase-input'), { target: { value } })
  fireEvent.click(screen.getByTestId('privacy-phrase-add'))
}
const results = () => screen.findByTestId('receipt-summary')

describe('privacy review flow', () => {
  it('sends nothing before the review is confirmed, then exactly the preview', async () => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    expect(calls).toHaveLength(0)
    expect(preview()).not.toContain(GSTIN)
    hidePhrase('Nila Example')
    const shown = preview()
    confirm()
    await results()
    expect(JSON.parse(calls[0]!.body)).toEqual({ noticeText: shown, language: 'en' })
    expect(calls[0]!.body).not.toMatch(new RegExp(`${GSTIN}|${NAME}|Nila`))
    expect(screen.getByTestId('taxpayer-gstin')).toHaveTextContent(GSTIN)
    expect(screen.getByTestId('placeholder-note')).toHaveTextContent('[REFERENCE_9]')
    expect(screen.getByTestId('notice-input-textarea')).toHaveValue(NOTICE)
  })

  it('toggles one suggestion by keyboard, hides all, shows all and relabels the action', () => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    const gstin = screen.getByRole('button', { name: `Hide GSTIN: ${GSTIN}` })
    expect(gstin).toHaveAttribute('aria-pressed', 'true')
    fireEvent.keyDown(gstin, { key: 'Enter' })
    expect(gstin).toHaveAttribute('aria-pressed', 'false')
    expect(preview()).toContain(GSTIN)
    fireEvent.keyDown(gstin, { key: ' ' })
    expect(preview()).not.toContain(GSTIN)
    fireEvent.click(screen.getByText('Show all suggestions'))
    expect(preview()).toBe(NOTICE)
    expect(screen.getByTestId('privacy-confirm')).toHaveTextContent(/^Analyze notice$/)
    fireEvent.click(screen.getByText('Hide all suggestions'))
    expect(screen.getByTestId('privacy-confirm')).toHaveTextContent('Analyze masked notice')
  })

  it('hides selected text and removes an incorrect manual mask', () => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    const node = Array.from(
      screen.getByTestId('privacy-notice').querySelectorAll('[data-start]')
    ).find(el => el.textContent?.includes('Nila Example'))!.firstChild!
    const at = node.textContent!.indexOf('Nila Example')
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + 'Nila Example'.length)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    act(() => {
      document.dispatchEvent(new Event('selectionchange'))
    })
    fireEvent.click(screen.getByTestId('privacy-hide-selection'))
    expect(preview()).toContain('Contact person [HIDDEN_1]')
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove your mask on: Nila Example', pressed: true })
    )
    expect(preview()).toContain('Nila Example')
  })

  it('reports phrases that are missing or too short', () => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    hidePhrase('zzzz-not-here')
    expect(screen.getByText('Those words were not found in the notice.')).toBeInTheDocument()
    hidePhrase('a')
    expect(screen.getByText('Enter at least 2 characters.')).toBeInTheDocument()
  })

  it('closes on Escape without sending, keeps decisions, and forgets them after an edit', () => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    hidePhrase('Nila Example')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('privacy-dialog')).toBeNull()
    openReview()
    expect(preview()).not.toContain('Nila Example')
    fireEvent.click(screen.getByTestId('privacy-back'))
    type(`${NOTICE}\nPAN: QQQQQ1111Q`)
    openReview()
    expect(preview()).toContain('PAN: [PAN_1]')
    expect(preview()).toContain('Nila Example')
    expect(calls).toHaveLength(0)
  })

  it('blocks a submission with nothing readable left', () => {
    render(<NoticeAnalyzer />)
    type(`GSTIN: ${GSTIN}      `)
    openReview()
    hidePhrase('GSTIN:')
    expect(screen.getByTestId('privacy-confirm')).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Too little readable text')
  })

  it('re-runs a language change with the approved text, and re-reviews edited text', async () => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    confirm()
    await results()
    fireEvent.click(screen.getByTestId('tab-hi'))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(JSON.parse(calls[1]!.body).noticeText).toBe(JSON.parse(calls[0]!.body).noticeText)
    await results()
    type(`${NOTICE}\nPhone: 98765 43210`)
    fireEvent.click(screen.getByTestId('tab-bn'))
    expect(screen.getByTestId('privacy-dialog')).toHaveAttribute('lang', 'bn')
    expect(calls).toHaveLength(2)
  })

  it('masks draft notes, never sends originals, and restores the draft locally', async () => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    confirm()
    await results()
    fireEvent.click(screen.getByTestId('open-draft-modal-btn'))
    fireEvent.change(screen.getByTestId('user-notes-input'), {
      target: { value: `${NAME} paid. Mail zed@example.test` },
    })
    expect(screen.getByTestId('notes-preview')).toHaveTextContent('[NAME_1] paid. Mail [EMAIL_1]')
    fireEvent.click(screen.getByTestId('generate-draft-btn'))
    const draft = await screen.findByTestId('draft-reply-text')
    expect(calls[1]!.body).not.toMatch(new RegExp(`${GSTIN}|${NAME}|zed@`))
    expect(draft).toHaveTextContent(`From ${NAME}. ${NAME} paid. Mail zed@example.test`)
    expect(screen.getByTestId('draft-placeholder-warning')).toHaveTextContent(GSTIN)
  })

  it.each([
    ['a new sample', () => fireEvent.click(screen.getByTestId('sample-gstr3a-btn'))],
    ['an edit', () => type(`${NOTICE} edited`)],
    ['clearing the notice', () => type('')],
  ])('ignores an in-flight response after %s', async (_label, change) => {
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    holding = true
    confirm()
    change()
    expect(calls[0]!.signal?.aborted).toBe(true)
    await act(async () => hold.forEach(release => release()))
    expect(screen.queryByTestId('analysis-results')).toBeNull()
  })

  it('aborts the request when the component is removed', () => {
    const view = render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    holding = true
    confirm()
    view.unmount()
    expect(calls[0]!.signal?.aborted).toBe(true)
  })

  it('clears results when the notice is cleared, and writes nothing to browser storage', async () => {
    const write = jest.spyOn(Storage.prototype, 'setItem')
    render(<NoticeAnalyzer />)
    type(NOTICE)
    openReview()
    confirm()
    await results()
    type('')
    expect(screen.queryByTestId('analysis-results')).toBeNull()
    expect(write).not.toHaveBeenCalled()
    expect(document.cookie).toBe('')
    write.mockRestore()
  })

  it('reviews uploaded text too, and drops an upload that arrives after newer typing', async () => {
    render(<NoticeAnalyzer />)
    expect(screen.getByTestId('upload-privacy-note')).toHaveTextContent('unmasked')
    const file = new File(['x'], 'n.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByTestId('pdf-file-input'), { target: { files: [file] } })
    await screen.findByTestId('upload-success-pill')
    openReview()
    expect(preview()).not.toContain(GSTIN)
    fireEvent.click(screen.getByTestId('privacy-back'))
    holding = true
    fireEvent.change(screen.getByTestId('pdf-file-input'), { target: { files: [file] } })
    type('newer typed notice text')
    await act(async () => hold.forEach(release => release()))
    expect(screen.getByTestId('notice-input-textarea')).toHaveValue('newer typed notice text')
  })
})
