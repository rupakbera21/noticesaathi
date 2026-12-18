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

describe('table layouts, currency variants, and conflict handling', () => {
  it('parses Markdown pipe tables with blank cells without bleeding into the next row', () => {
    const text = [
      '| Component | Amount (INR) |',
      '|---|---|',
      '| Tax | Rs 65,000 |',
      '| Interest |  |',
      '| Penalty | Rs 5,000 |',
      '| Total Stated Demand | Rs 70,000 |',
    ].join('\n')
    const res = detectAmounts(text)
    expect(res.detectedTaxAmount).toBe(65000)
    expect(res.detectedInterestAmount).toBeNull()
    expect(res.sources.interestDemand?.status).toBe('absent')
    expect(res.detectedPenaltyAmount).toBe(5000)
    expect(res.detectedTotalAmount).toBe(70000)
  })

  it('parses pipe-delimited rows without outer pipes', () => {
    const text =
      'Particulars | Amount\n--- | ---\nTax | ₹4,50,000\nInterest | ₹50,000\nPenalty | Nil\nTotal Stated Demand | ₹5,00,000'
    const res = detectAmounts(text)
    expect(res.detectedTaxAmount).toBe(450000)
    expect(res.detectedInterestAmount).toBe(50000)
    expect(res.detectedPenaltyAmount).toBe(0)
    expect(res.detectedTotalAmount).toBe(500000)
  })

  it('parses columnar tables with rearranged headers and blank cells', () => {
    const text = [
      '| Penalty | Tax | Interest | Total |',
      '| --- | --- | --- | --- |',
      '| Rs 1,000 | Rs 10,000 |  | Rs 11,000 |',
    ].join('\n')
    const res = detectAmounts(text)
    expect(res.detectedTaxAmount).toBe(10000)
    expect(res.detectedInterestAmount).toBeNull()
    expect(res.detectedPenaltyAmount).toBe(1000)
    expect(res.detectedTotalAmount).toBe(11000)
  })

  it('supports INR currency and preserves Rs 0 total beside nonzero historical payment', () => {
    const text =
      'Amount already paid via DRC-03: INR 1,20,000.\nTax: INR 0\nTotal Stated Demand: Rs 0'
    const res = detectAmounts(text)
    expect(res.detectedTaxAmount).toBe(0)
    expect(res.detectedTotalAmount).toBe(0)
  })

  it('deduplicates equivalent totals and marks contradictory totals uncertain', () => {
    const dup = detectAmounts('Total: Rs 50,000\nGrand Total: ₹50,000')
    expect(dup.detectedTotalAmount).toBe(50000)
    expect(dup.sources.totalStatedDemand?.status).toBe('stated')

    const conflict = detectAmounts('Total Stated Demand: Rs 80,000\nGrand Total: Rs 95,000')
    expect(conflict.detectedTotalAmount).toBeNull()
    expect(conflict.sources.totalStatedDemand?.status).toBe('uncertain')
  })

  it('keeps missing total as null even when all components are present', () => {
    const res = detectAmounts('Tax: Rs 25,000\nInterest: Rs 2,500\nPenalty: Rs 5,000')
    expect(res.detectedTaxAmount).toBe(25000)
    expect(res.detectedInterestAmount).toBe(2500)
    expect(res.detectedPenaltyAmount).toBe(5000)
    expect(res.detectedTotalAmount).toBeNull()
    expect(res.sources.totalStatedDemand?.status).toBe('absent')
  })

  it('metamorphic: reordered pipe-table rows and harmless spacing preserve extracted amounts', () => {
    const base = detectAmounts(
      '| Tax | Rs 50,000 |\n| Interest | Rs 5,000 |\n| Penalty | Rs 2,500 |\n| Total Stated Demand | Rs 57,500 |'
    )
    const reordered = detectAmounts(
      '| Penalty |   Rs   2,500 |\n| Total Stated Demand | Rs 57,500 |\n| Tax | Rs 50,000 |\n| Interest | Rs 5,000 |'
    )
    expect(reordered.detectedTaxAmount).toBe(base.detectedTaxAmount)
    expect(reordered.detectedInterestAmount).toBe(base.detectedInterestAmount)
    expect(reordered.detectedPenaltyAmount).toBe(base.detectedPenaltyAmount)
    expect(reordered.detectedTotalAmount).toBe(base.detectedTotalAmount)
  })

  it('preserves leading blank cell alignment in outer-pipe-less tables and rejects OCR letter-O numbers', () => {
    const leadingBlank = [
      'FORM GST DRC-01',
      'Tax | Interest | Penalty | Total',
      '    | 10,000   | 5,000   | 6,00,000',
    ].join('\n')
    const resBlank = detectAmounts(leadingBlank)
    expect(resBlank.detectedTaxAmount).toBeNull()
    expect(resBlank.sources.taxDemand?.status).toBe('absent')
    expect(resBlank.detectedInterestAmount).toBe(10000)
    expect(resBlank.detectedPenaltyAmount).toBe(5000)
    expect(resBlank.detectedTotalAmount).toBe(600000)

    const ocrO = detectAmounts('Total stated demand | 8O,000\nPenalty: Rs 6O0')
    expect(ocrO.detectedTotalAmount).toBeNull()
    expect(ocrO.sources.totalStatedDemand?.status).toBe('uncertain')
    expect(ocrO.detectedPenaltyAmount).toBeNull()
    expect(ocrO.sources.penaltyDemand?.status).toBe('uncertain')
  })
})
