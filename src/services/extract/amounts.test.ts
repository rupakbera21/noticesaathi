/** @jest-environment node */
import { spawnSync } from 'node:child_process'
import { detectAmounts } from './amounts'

it.each([
  ['Tax: Rs 12.5', 'detectedTaxAmount', 12.5],
  ['Tax Demand = ₹ 1,00,000.25', 'detectedTaxAmount', 100000.25],
  ['Interest under Section 50: Rs 500', 'detectedInterestAmount', 500],
  ['Penalty under Section 74: ₹20', 'detectedPenaltyAmount', 20],
  ['Total Stated Demand: Rs 42,000', 'detectedTotalAmount', 42000],
  ['Late fee: Nil', 'detectedOtherAmount', 0],
] as const)('extracts %s', (text, key, amount) => {
  expect(detectAmounts(text)[key]).toBe(amount)
})

it.each(['Tax', 'Interest', 'Penalty', 'Total'])(
  'terminates on a 25,000-character %s whitespace attack',
  label => {
    const script = `import {detectAmounts} from './src/services/extract/amounts.ts'; const result=detectAmounts(${JSON.stringify(label)}+' '.repeat(24990)+'x'); if(Object.values(result).some(v=>typeof v==='number')) process.exit(2);`
    const child = spawnSync(
      process.execPath,
      ['--no-warnings', '--experimental-strip-types', '--input-type=module', '-e', script],
      { cwd: process.cwd(), timeout: 2000, encoding: 'utf8' }
    )
    expect(child.error).toBeUndefined()
    expect(child.status).toBe(0)
  }
)

it('does not treat punctuation as an explicit zero', () => {
  const amount = detectAmounts('Tax: ,,,')
  expect(amount.detectedTaxAmount).toBeNull()
  expect(amount.sources.taxDemand?.status).toBe('uncertain')
})
