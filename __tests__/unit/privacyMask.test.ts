import { extractWithRules } from '@/services/extract/ruleBasedExtract'
import { buildMask } from '@/features/privacy/mask'
import {
  maskNotes,
  restoreDeep,
  restoreText,
  unresolvedPlaceholders,
} from '@/features/privacy/restore'

const SOURCE =
  'GSTIN: 19ABCDE1234F1Z5\nLegal Name: Example Traders\nAsk Kiran Sample. Kiran Sample signs.'
const none = new Set<string>()

describe('choices', () => {
  it('reveals and re-hides one identifier', () => {
    const key = buildMask(SOURCE).spans[0]!.key
    const shown = buildMask(SOURCE, { revealed: new Set([key]), phrases: [] })
    expect(shown.maskedText).toContain('19ABCDE1234F1Z5')
    expect(shown.maskedText).not.toContain('Example Traders')
    expect([...shown.mapping.values()]).toEqual(['Example Traders'])
    expect(buildMask(SOURCE).maskedText).not.toContain('19ABCDE1234F1Z5')
  })

  it('reveals everything, giving back the exact source', () => {
    const revealed = new Set(buildMask(SOURCE).spans.map(s => s.key))
    const result = buildMask(SOURCE, { revealed, phrases: [] })
    expect(result.maskedText).toBe(SOURCE)
    expect(result.hiddenCount).toBe(0)
  })

  it('hides every occurrence of a manual phrase, and undo restores it', () => {
    const hidden = buildMask(SOURCE, { revealed: none, phrases: ['kiran sample'] })
    expect(hidden.maskedText.match(/\[HIDDEN_1\]/g)).toHaveLength(2)
    expect(hidden.maskedText).not.toMatch(/Kiran/)
    expect(buildMask(SOURCE, { revealed: none, phrases: [] }).maskedText).toContain('Kiran Sample')
  })

  it('keeps the rest of a suggestion hidden when a manual phrase overlaps it', () => {
    const result = buildMask(SOURCE, { revealed: none, phrases: ['Traders\nAsk'] })
    expect(result.maskedText).not.toMatch(/Example|Traders|Ask/)
  })

  it('hides a phone inside an address independently of the address', () => {
    const text = 'Address: 4 Sample Lane, Ph 98765 43210, Pune'
    const all = buildMask(text)
    expect(all.maskedText).not.toMatch(/Sample|98765|Pune/)
    const address = new Set(all.spans.filter(s => s.category === 'ADDRESS').map(s => s.key))
    const shown = buildMask(text, { revealed: address, phrases: [] })
    expect(shown.maskedText).toContain('Sample Lane')
    expect(shown.maskedText).not.toContain('98765')
  })

  it('produces different mappings for different cases', () => {
    const a = buildMask('PAN ABCDE1234F')
    const b = buildMask('PAN PQRST6789K')
    expect(restoreText('[PAN_1]', a.mapping)).toBe('ABCDE1234F')
    expect(restoreText('[PAN_1]', b.mapping)).toBe('PQRST6789K')
  })
})

describe('local restoration', () => {
  const { mapping, maskedText } = buildMask(SOURCE)

  it('restores only exact generated placeholders, without mutating the masked data', () => {
    const masked = { a: 'For [GSTIN_1]', b: ['[gstin_1]', '[GSTIN 1]', '[GSTIN_9]'], n: 5 }
    expect(restoreDeep(masked, mapping)).toEqual({
      a: 'For 19ABCDE1234F1Z5',
      b: ['[gstin_1]', '[GSTIN 1]', '[GSTIN_9]'],
      n: 5,
    })
    expect(masked.a).toBe('For [GSTIN_1]')
  })

  it('flags altered or unknown placeholders but not ones the user typed', () => {
    const issues = unresolvedPlaceholders(
      { x: '[GSTIN 1] [NAME_7] [PAN_1]' },
      mapping,
      `${maskedText} [PAN_1]`
    )
    expect(issues).toEqual(['[GSTIN 1]', '[NAME_7]'])
  })

  it('does not restore recursively when an original looks like a placeholder', () => {
    const crafted = new Map([
      ['[NAME_1]', '[PAN_1]'],
      ['[PAN_1]', 'secret'],
    ])
    expect(restoreText('[NAME_1]', crafted)).toBe('[PAN_1]')
  })
})

describe('draft notes', () => {
  const session = buildMask(SOURCE)

  it('reuses placeholders for hidden values and numbers new ones without collisions', () => {
    const notes = 'example traders paid. Other GSTIN 27PQRST6789K1Z3, mail a@example.test'
    const result = maskNotes(notes, session.mapping, none, session.maskedText)
    expect(result.text).toBe('[NAME_1] paid. Other GSTIN [GSTIN_2], mail [EMAIL_1]')
    expect(result.mapping.get('[GSTIN_2]')).toBe('27PQRST6789K1Z3')
    expect(result.mapping.get('[GSTIN_1]')).toBe('19ABCDE1234F1Z5')
  })

  it('leaves values the user chose to reveal', () => {
    const key = session.spans[0]!.key
    const shown = buildMask(SOURCE, { revealed: new Set([key]), phrases: [] })
    const result = maskNotes(
      'GSTIN 19ABCDE1234F1Z5',
      shown.mapping,
      new Set([key]),
      shown.maskedText
    )
    expect(result.text).toBe('GSTIN 19ABCDE1234F1Z5')
  })

  it('handles empty notes and notes ending in an unfinished address', () => {
    expect(maskNotes('', session.mapping, none, session.maskedText).text).toBe('')
    expect(maskNotes('Address:', session.mapping, none, session.maskedText).text).toBe('Address:')
    expect(maskNotes('Address: 4 Lane,', session.mapping, none, session.maskedText).text).toMatch(
      /^Address: \[ADDRESS_1\],$/
    )
  })
})

it('keeps an inline deadline visible after masking a multiline address', () => {
  const source = 'Address: 4 Sample Lane,\n    Example City; Reply deadline: 15/12/2026'
  const { maskedText } = buildMask(source)
  expect(maskedText).toBe('Address: [ADDRESS_1],\n    [ADDRESS_2]; Reply deadline: 15/12/2026')
  expect(extractWithRules(maskedText).detectedExplicitDeadline).toBe('15/12/2026')
})

it.each(['X', 'कुमार'])('masks a residual surname after a manual overlap: %s', surname => {
  const { maskedText } = buildMask('Legal Name: Sample ' + surname, {
    revealed: none,
    phrases: ['Sample'],
  })
  expect(maskedText).toBe('Legal Name: [HIDDEN_1] [NAME_1]')
})

it('distinguishes international numbers with identical last ten digits', () => {
  const { mapping, maskedText } = buildMask(
    'Phone: +44 9876543210\nPhone: +91 9876543210\nMobile: 09876543210'
  )
  expect([...mapping.values()]).toEqual(['+44 9876543210', '+91 9876543210'])
  expect(maskedText).toBe('Phone: [PHONE_1]\nPhone: [PHONE_2]\nMobile: [PHONE_2]')
})
