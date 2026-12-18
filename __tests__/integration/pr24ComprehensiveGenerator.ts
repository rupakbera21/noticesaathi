export interface GeneratedExpected {
  reply?: string
  amounts?: [number, number, number, number]
  escalate?: boolean
  unreadable?: string
  privateLines?: string[]
  prose?: string
  tax?: number
  fraud?: boolean
  refs?: string[]
  unverified?: boolean
}

export interface GeneratedCase {
  id: string
  group: string
  input: string
  expected: GeneratedExpected
}

type AddFn = (group: string, text: string, expected: GeneratedExpected) => void

function addDateCases(add: AddFn) {
  const joiners = [' and ', ', ', '. ', '\n', '\r\n', '; ']
  for (const sep of joiners) {
    for (const what of [
      'payment due date',
      'payment\ndue date',
      'appeal deadline',
      'hearing date',
      'reply deadline',
    ]) {
      const start = 'Reply deadline: 12/03/2026'
      const change = 'The ' + what + ' is extended to 24/03/2026.'
      add('dates', start + sep + change, {
        reply: what === 'reply deadline' ? '24 Mar 2026' : '12 Mar 2026',
      })
      if (what !== 'reply deadline') {
        add('dates', change.slice(0, -1) + sep + start, { reply: '12 Mar 2026' })
      }
    }
  }
}

function addFinancialAndUnreadableCases(add: AddFn) {
  for (const currency of ['Rs ', '₹', 'INR ']) {
    for (const sep of [', ', '. ', '; ', '\n', '\r\n']) {
      const parts = ['Tax: @2,100', 'Interest: @75.50', 'Penalty: @10', 'Total: @2,185.50']
      add('financial', parts.join(sep).replaceAll('@', currency), {
        amounts: [2100, 75.5, 10, 2185.5],
        escalate: false,
      })
    }
    for (const token of ['7 50 000', '7 O,000', '7,,000', '7, 50,000', '7,5O,000', '7.50.00']) {
      for (const [prefix, suffix] of [
        ['Total: ', ''],
        ['| Tax | Total |\n| 12 | ', ' |'],
      ]) {
        add('unreadable', prefix + currency + token + suffix, { unreadable: token })
      }
    }
  }
}

function addAddressAndNegationCases(add: AddFn) {
  for (const sep of ['\n', '\r\n']) {
    for (const site of ['The Heights', 'The Orchid Apartments', 'Lake Residency', 'New Town']) {
      const privateLines = ['Amber Test Traders', '18 North Road', site, 'Kolkata 700091']
      for (const prose of ['The department alleges fraud.', 'Submit your reply by 12/03/2026.']) {
        const fact: Partial<GeneratedExpected> = prose.startsWith('The')
          ? { fraud: true, escalate: true }
          : { reply: '12 Mar 2026' }
        add('address', ['To,', ...privateLines, prose, 'Tax: Rs 1,200'].join(sep), {
          privateLines,
          prose,
          tax: 1200,
          ...fact,
        })
      }
    }
  }
  for (const negative of [
    'No evidence of fraud was found',
    'Fraud was not alleged',
    'The department found no fraud',
    'The taxpayer denies fraud',
  ]) {
    add('negation', negative + '.', { fraud: false, escalate: false })
    for (const sep of [' but ', '. However, ', '\n']) {
      const yes = 'the department alleges wilful suppression of facts'
      add('negation', negative + sep + yes + '.', { fraud: true, escalate: true })
      add('negation', yes + sep + negative + '.', { fraud: true, escalate: true })
    }
  }
}

function addReferenceAndCombinedCases(add: AddFn) {
  for (const [kind, id] of [
    ['Section', '61'],
    ['Rule', '99'],
  ] as const) {
    for (const suffix of [
      '50% was paid.',
      '50.00 rupees were paid.',
      '15/03/2026 is the hearing date.',
      '2025',
      '50,000 rupees were paid.',
      '50 percent was paid.',
    ]) {
      add('references', kind + ' ' + id + ', ' + suffix, { refs: [kind + ' ' + id] })
    }
  }
  add('references', 'Sections 61 and 62', { refs: ['Section 61', 'Section 62'] })
  add('references', 'Rules 68 and 99', { refs: ['Rule 68', 'Rule 99'] })
  add('references', 'Section 61 ( 2 ) and Rule 99\n(2)', {
    refs: ['Section 61(2)', 'Rule 99(2)'],
    unverified: true,
  })
  for (const sep of ['\n', '\r\n']) {
    const privateLines = ['Seaside Test Traders', '17 North Road', 'The Heights', 'Kolkata 700091']
    const prose = 'Fraud was not alleged.'
    const text = [
      'To,',
      ...privateLines,
      prose,
      'Section 61, 50% of the amount was paid.',
      'Tax: Rs 1,000, Interest: Rs 200, Penalty: Rs 50, Total: Rs 1,250.',
      'Reply deadline: 12/03/2026',
      'Payment due date is extended to 24/03/2026.',
    ].join(sep)
    add('combined', text, {
      privateLines,
      prose,
      refs: ['Section 61'],
      amounts: [1000, 200, 50, 1250],
      fraud: false,
      escalate: false,
      reply: '12 Mar 2026',
    })
  }
}

export function makeCases(): GeneratedCase[] {
  const rows: GeneratedCase[] = []
  const add: AddFn = (group, text, expected) =>
    rows.push({
      id: group + '-' + (rows.length + 1),
      group,
      input: 'FORM GST ' + (group === 'dates' ? 'ASMT-10' : 'DRC-01') + '\n' + text,
      expected,
    })
  addDateCases(add)
  addFinancialAndUnreadableCases(add)
  addAddressAndNegationCases(add)
  addReferenceAndCombinedCases(add)
  return rows
}
