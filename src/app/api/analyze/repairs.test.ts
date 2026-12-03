/** @jest-environment node */
import { NextRequest } from 'next/server'
import { POST } from './route'
import { POST as draftReply } from '../draft-reply/route'
import { GeminiProvider } from '@/services/ai/geminiProvider'
import { GroqProvider } from '@/services/ai/groqProvider'
// Tests must never contact Redis or allow a paid request.
jest.mock('@/services/rateLimit', () => ({
  checkRateLimit: jest.fn(async (_identifier: string, paid = false) => ({
    success: !paid,
    limit: 10,
    remaining: 9,
    reset: Date.now() + 60000,
  })),
}))
const analyze = (noticeText: string, processing = 'rules') =>
  POST(
    new NextRequest('http://localhost/api/analyze', {
      method: 'POST',
      body: JSON.stringify({ noticeText, processing }),
    })
  )
it('retains exact form, section, decimal, negation and explicit nil, with submitted source spans', async () => {
  const { notice, escalation, totals } = await (
    await analyze(
      'FORM DRC-01A. Section 74A. No fraud alleged. Tax: Rs 12.5\nInterest: Nil\nPenalty: 0\nLate fee: 25\nTotal: 38'
    )
  ).json()
  expect(notice).toMatchObject({
    noticeType: 'DRC_01A',
    taxDemand: 12.5,
    interestDemand: 0,
    otherDemand: 25,
    fraudStatus: 'denied',
    sectionsCited: ['Section 74A'],
  })
  expect(notice.amountSources.taxDemand.phrase).toBe('Tax: Rs 12.5')
  expect(escalation.shouldEscalate).toBe(false)
  expect(totals).toMatchObject({ isConsistent: true, computedTotal: 37.5, difference: 0.5 })
})
it('does not allocate a total, infer a date or hide unreadable interest', async () => {
  const { notice, deadline, totals } = await (
    await analyze(
      'Period: 01/01/2024. Total Demand: Rs 900\nInterest: illegible\nReply within thirty days of receipt.'
    )
  ).json()
  expect(notice).toMatchObject({
    totalStatedDemand: 900,
    taxDemand: null,
    interestDemand: null,
    noticeDate: null,
    replyDaysAllowed: 30,
  })
  expect(notice.amountSources.taxDemand.status).toBe('absent')
  expect(notice.amountSources.interestDemand.status).toBe('uncertain')
  expect(deadline.status).toBe('uncertain')
  expect(totals.computedTotal).toBeNull()
})
it.each([
  ['Reply deadline: 31/02/2024', 'uncertain'],
  ['Reply deadline: 29/02/2024', 'explicit'],
  ['Served on: 01/02/2024. Reply within 15 days of service', 'derived'],
])('preserves deadline provenance', async (text, status) => {
  const { notice, deadline, explanations } = await (await analyze(text!)).json()
  expect(deadline.status).toBe(status)
  expect(notice.resolvedDeadline.status).toBe(status)
  if (deadline.formattedDate)
    for (const exp of Object.values(explanations)) expect(exp).toContain(deadline.formattedDate)
})
it('runs rules only and refuses paid work without distributed quota', async () => {
  const g = jest
      .spyOn(GeminiProvider.prototype, 'extractNotice')
      .mockRejectedValue(new Error('Unexpected provider call')),
    q = jest
      .spyOn(GroqProvider.prototype, 'extractNotice')
      .mockRejectedValue(new Error('Unexpected provider call'))
  expect((await analyze('A synthetic generic request for review')).status).toBe(200)
  expect((await analyze('A synthetic generic request for review', 'providers')).status).toBe(429)
  expect(g).not.toHaveBeenCalled()
  expect(q).not.toHaveBeenCalled()
  jest.restoreAllMocks()
})

it('requires review when two source amounts conflict', async () => {
  const { notice, escalation } = await (
    await analyze('Tax: Rs 12.5.\nTax: Rs 17.5.\nDuplicate labels')
  ).json()
  expect(notice.taxDemand).toBeNull()
  expect(notice.amountSources.taxDemand.status).toBe('uncertain')
  expect(escalation.shouldEscalate).toBe(true)
})

it.each([
  [
    'Date: 01/01/2026\nServed on: 05/01/2026\nReply within 15 days from date of notice.',
    'derived',
    '16 Jan 2026',
  ],
  ['Served on: 05/01/2026\nReply within 15 days from date of notice.', 'uncertain', null],
  [
    'Date: 01/01/2026\nServed on: 05/01/2026\nReply within 15 days of service.',
    'derived',
    '20 Jan 2026',
  ],
  [
    'Date: 01/01/2026\nServed on: 05/01/2026\nReply within 15 days of issue date.',
    'derived',
    '16 Jan 2026',
  ],
  ['Date: 01/01/2026\nServed on: 05/01/2026\nReply within 15 days.', 'uncertain', null],
  ['Reply due date: 2026-12-31.', 'explicit', '31 Dec 2026'],
  ['Served on: 2026-02-01\nReply within 15 days of service.', 'derived', '16 Feb 2026'],
  ['Reply due date: 2026-02-30.', 'uncertain', null],
])('preserves the stated anchor and supports year-first dates', async (text, status, date) => {
  const { notice, deadline, explanations } = await (
    await analyze('FORM GST ASMT-10\n' + text)
  ).json()
  expect(deadline.status).toBe(status)
  expect(deadline.formattedDate).toBe(date)
  expect(notice.deadlinePhrase).toBeTruthy()
  if (date)
    for (const explanation of Object.values(explanations)) expect(explanation).toContain(date)
})

it('does not turn section numbers into monetary demands', async () => {
  const { notice, totals } = await (
    await analyze(
      'FORM GST ASMT-10. Interest under Section 50 is payable. Penalty under Section 74 is applicable.'
    )
  ).json()
  expect(notice.interestDemand).toBeNull()
  expect(notice.penaltyDemand).toBeNull()
  expect(totals.computedTotal).toBeNull()
})

it('does not describe an issue-anchored deadline as receipt-based', async () => {
  const { notice, deadline, explanations } = await (
    await analyze(
      'FORM GST ASMT-10\nDate: 01/01/2026\nReply within 15 days from date of notice.\nReceipt of this notice is acknowledged.'
    )
  ).json()
  expect(deadline.formattedDate).toBe('16 Jan 2026')
  expect(notice.isReceiptBased).toBe(false)
  for (const explanation of Object.values(explanations)) expect(explanation).not.toMatch(/receipt/i)
})

it.each(['18% per annum', '18.25 %', '18 per cent'])(
  'does not report an interest rate (%s) as a demand',
  async rate => {
    const { notice } = await (await analyze(`FORM GST ASMT-10\nInterest: ${rate}`)).json()
    expect(notice.interestDemand).toBeNull()
    expect(notice.amountSources.interestDemand).toMatchObject({
      status: 'uncertain',
      phrase: `Interest: ${rate}`,
    })
  }
)

it('keeps uncertainty when only one explicitly labelled tax amount is readable', async () => {
  const { notice, escalation } = await (
    await analyze('FORM GST ASMT-10\nTax: 10000\nTax amount: illegible')
  ).json()
  expect(notice.taxDemand).toBeNull()
  expect(notice.amountSources.taxDemand).toEqual({
    status: 'uncertain',
    phrase: 'Tax amount: illegible',
  })
  expect(escalation.shouldEscalate).toBe(true)
})

it.each([
  'Supply documents within fifteen days of receipt.\nReply within 30 days from date of issue.',
  'Reply within thirty days from date of issue. Supply documents within 15 days of receipt.',
])('ties the day count and anchor to the reply window: %s', async windows => {
  const { notice, deadline } = await (
    await analyze(`Date: 01/01/2026\nServed on: 05/01/2026\n${windows}`)
  ).json()
  expect(notice.replyDaysAllowed).toBe(30)
  expect(notice.deadlinePhrase).toMatch(/^within (30|thirty) days from date of issue$/)
  expect(deadline).toMatchObject({ status: 'derived', formattedDate: '31 Jan 2026' })
})

it('does not choose between conflicting reply windows', async () => {
  const { notice, deadline } = await (
    await analyze(
      'Date: 01/01/2026\nServed on: 05/01/2026\nReply within 15 days of receipt. Reply within 30 days from date of issue.'
    )
  ).json()
  expect(notice.replyDaysAllowed).toBeNull()
  expect(deadline).toMatchObject({ status: 'uncertain', formattedDate: null })
})

it.each(['DRC01A', 'DRC 01A', 'DRC-01A'])('normalizes form %s', async form => {
  const { notice } = await (await analyze(`FORM ${form}. Synthetic notice.`)).json()
  expect(notice).toMatchObject({ noticeType: 'DRC_01A', formsCited: ['DRC-01A'] })
})

it('passes all analyzed citations to drafting beyond the old 32-citation limit', async () => {
  const sections = Array.from({ length: 40 }, (_, i) => `Section ${i + 1}`)
  const rules = Array.from({ length: 40 }, (_, i) => `Rule ${i + 1}`)
  const analyzed = await analyze([...sections, ...rules].join('\n'))
  expect(analyzed.status).toBe(200)
  const { notice } = await analyzed.json()
  expect(notice.sectionsCited).toEqual(sections)
  expect(notice.rulesCited).toEqual(rules)
  const drafted = await draftReply(
    new NextRequest('http://localhost/api/draft-reply', {
      method: 'POST',
      body: JSON.stringify({ notice }),
    })
  )
  expect(drafted.status).toBe(200)
  expect(await drafted.json()).toMatchObject({ success: true })
})
