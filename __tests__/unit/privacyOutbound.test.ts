import { buildMask, NO_CHOICES, spanKey } from '@/features/privacy/mask'
import { createCase } from '@/features/privacy/session'
import { redactOutbound } from '@/features/privacy/outbound'
import { restoreDeep } from '@/features/privacy/restore'

const source =
  'FORM GST ASMT-10\nGSTIN: 07TESTU9999R1Z9\nTrade Name: Canary Synthetic Traders\nReference No: ORIGINAL-REF-001\nTax demand: Rs 42,001.50\nSection 61 and Rule 99'
const reviewed = createCase(source, NO_CHOICES, buildMask(source, NO_CHOICES))

test('later requests protect restored and newly edited identities without changing business facts', () => {
  const local = {
    taxpayerGstin: '07TESTU9999R1Z9',
    taxpayerTradeName: 'New Synthetic Business',
    noticeReferenceNumber: 'NEW-REF-002',
    taxDemand: 42001.5,
    documentsRequested: ['Contact canary@example.test and Canary Synthetic Traders'],
    sectionsCited: ['Section 61'],
    rulesCited: ['Rule 99'],
    noticeDate: '2025-08-18',
    replyDaysAllowed: 30,
  }
  const outbound = redactOutbound(local, reviewed)
  const serialized = JSON.stringify(outbound.value)
  for (const secret of [
    '07TESTU9999R1Z9',
    'New Synthetic Business',
    'NEW-REF-002',
    'canary@example.test',
    'Canary Synthetic Traders',
  ])
    expect(serialized).not.toContain(secret)
  expect(outbound.value.taxDemand).toBe(42001.5)
  expect(outbound.value.noticeDate).toBe(local.noticeDate)
  expect(outbound.value.sectionsCited).toEqual(local.sectionsCited)
  expect(outbound.value.rulesCited).toEqual(local.rulesCited)
  expect(restoreDeep(outbound.value, outbound.mapping)).toEqual(local)
  expect(reviewed.mapping.has(outbound.value.taxpayerTradeName)).toBe(false)
})

test('approved reveal choices are respected, and case mappings are never serialized', () => {
  const revealed = new Set([spanKey('GSTIN', '07TESTU9999R1Z9')])
  const choices = { ...NO_CHOICES, revealed }
  const approved = createCase(source, choices, buildMask(source, choices))
  const { value } = redactOutbound(
    { taxpayerGstin: '07TESTU9999R1Z9', taxpayerTradeName: 'Canary Synthetic Traders' },
    approved
  )
  expect(value.taxpayerGstin).toBe('07TESTU9999R1Z9')
  expect(value.taxpayerTradeName).toMatch(/^\[NAME_/)
  expect(Object.keys(value)).toEqual(['taxpayerGstin', 'taxpayerTradeName'])
})

test('new notes and literal placeholders cannot overwrite an existing mapping', () => {
  const value = redactOutbound(
    { userNotes: 'Keep literal [EMAIL_1]. Email: canary@example.test\nGSTIN: 07TESTU9999R1Z9' },
    reviewed
  )
  expect(value.value.userNotes).toContain('[EMAIL_1]')
  expect(value.value.userNotes).toContain('[EMAIL_2]')
  expect(value.mapping.get('[EMAIL_1]')).toBeUndefined()
  for (const [key, original] of reviewed.mapping) expect(value.mapping.get(key)).toBe(original)
})

test('masks manual substrings in later fields without modifying placeholders', () => {
  const choices = { ...NO_CHOICES, phrases: ['GSTIN', 'ledger'] }
  const source = 'Hide the term GSTIN and the word ledger.'
  const approved = createCase(source, choices, buildMask(source, choices))
  const { value, mapping } = redactOutbound(
    { documentsRequested: ['PurchaseLedger.xlsx [GSTIN_8] [HIDDEN_2]'] },
    approved
  )
  expect(value.documentsRequested).toEqual(['Purchase[HIDDEN_2].xlsx [GSTIN_8] [HIDDEN_2]'])
  expect(restoreDeep(value, mapping).documentsRequested[0]).toContain('Purchaseledger.xlsx')
})

test('masks a complete known name containing a placeholder-like literal', () => {
  const name = 'Sample Merchant [NAME_9]'
  const source = 'Trade Name: ' + name
  const approved = createCase(source, NO_CHOICES, buildMask(source))
  const { value, mapping } = redactOutbound(
    { taxpayerTradeName: name, documentsRequested: ['Keep [NAME_9]'] },
    approved
  )
  expect(value.taxpayerTradeName).toBe('[NAME_1]')
  expect(value.documentsRequested).toEqual(['Keep [NAME_9]'])
  expect(restoreDeep(value, mapping).taxpayerTradeName).toBe(name)
})
