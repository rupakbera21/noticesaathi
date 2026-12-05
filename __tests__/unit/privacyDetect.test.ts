import { buildMask, NO_CHOICES } from '@/features/privacy/mask'
import { detectIdentifiers } from '@/features/privacy/detect'

const found = (text: string) =>
  buildMask(text).spans.map(s => `${s.category}=${text.slice(s.start, s.end)}`)

describe('identifier detection', () => {
  it('prefers one GSTIN match over the PAN embedded in it', () => {
    expect(found('GSTIN: 19ABCDE1234F1Z5')).toEqual(['GSTIN=19ABCDE1234F1Z5'])
  })

  it('finds a standalone PAN', () => {
    expect(found('PAN ABCDE1234F on record')).toEqual(['PAN=ABCDE1234F'])
  })

  it('finds an email address, including one containing a PAN', () => {
    expect(found('Write to ABCDE1234F@example.test.')).toEqual(['EMAIL=ABCDE1234F@example.test'])
  })

  it.each([
    '+91 98765 43210',
    '+91-9876543210',
    '+919876543210',
    '91 98765 43210',
    '09876543210',
    '987-654-3210',
    '98765 43210',
  ])('suggests the phone format %s', phone => {
    expect(found(`Call ${phone} today`)).toEqual([`PHONE=${phone}`])
  })

  it('marks a bare number as uncertain and a labelled one as likely', () => {
    expect(detectIdentifiers('Call 9876543210')[0]?.confidence).toBe('possible')
    const labelled = buildMask('Mobile No: 9876543210').spans
    expect(labelled.map(s => s.confidence)).toEqual(['likely'])
  })

  it('finds contextual names, addresses, references and bank details', () => {
    const text = [
      'Legal Name: M/s Example Traders',
      'Trade Name - Example Mart',
      'Address: 4, Sample Lane,',
      'Pune 411001',
      'Reference No: ABC/2024/0001',
      'DIN: 20240812ABCD0000XY12',
      'Bank Account No: 123456789012',
      'IFSC Code: TEST0001234',
    ].join('\n')
    expect(found(text)).toEqual([
      'NAME=Example Traders',
      'NAME=Example Mart',
      'ADDRESS=4, Sample Lane',
      'ADDRESS=Pune 411001',
      'REFERENCE=ABC/2024/0001',
      'REFERENCE=20240812ABCD0000XY12',
      'BANK=123456789012',
      'BANK=TEST0001234',
    ])
  })

  it('supports Hindi and Bengali labels and digits, preserving other text', () => {
    const text = 'करदाता का नाम: रवि स्टोर\nফোন নম্বর: ৯৮৭৬৫৪৩২১০\nकर: ₹5,000 देय है।\n'
    expect(buildMask(text).maskedText).toBe(
      'करदाता का नाम: [NAME_1]\nফোন নম্বর: [PHONE_1]\nकर: ₹5,000 देय है।\n'
    )
  })

  it.each([
    'Tax: Rs 6,80,000 Interest: Rs 1,12,000 Total Stated Demand: Rs 14,72,000',
    'Date: 10/08/2024. Tax Period: April 2023 to March 2024. FY 2023-24',
    'FORM GST ASMT-10, DRC-01, DRC-01A, GSTR-3A, GSTR-3B under Section 73(5) and Rule 142(1A)',
    'Reply within 30 days of receipt of this notice',
    'See https://cbic-gst.gov.in/pdf/9876543210.pdf',
    'Invoice No 9876543210 for Rs 9876543210 and challan 8765432109',
    'Order value ₹9876543210.00',
    'HSN 99831300 turnover 123456789012',
    'With reference to Notice: the Name of the Act is cited',
  ])('does not suggest masking: %s', text => {
    expect(found(text)).toEqual([])
  })
})

describe('placeholders', () => {
  it('reuses one placeholder for repeated identifiers', () => {
    const text =
      'Legal Name: M/s Example Traders\nDear EXAMPLE TRADERS, GSTIN 19ABCDE1234F1Z5 and 19abcde1234f1z5'
    expect(buildMask(text).maskedText).toBe(
      'Legal Name: M/s [NAME_1]\nDear [NAME_1], GSTIN [GSTIN_1] and [GSTIN_1]'
    )
  })

  it('never reuses a placeholder already present in the input', () => {
    const text = 'Note [GSTIN_1] [gstin_2] GSTIN 19ABCDE1234F1Z5'
    const result = buildMask(text)
    expect(result.maskedText).toBe('Note [GSTIN_1] [gstin_2] GSTIN [GSTIN_3]')
    expect([...result.mapping.keys()]).toEqual(['[GSTIN_3]'])
  })

  it('does not change the source and keeps line breaks and emoji intact', () => {
    const text = '😀 PAN: ABCDE1234F\r\n\r\nদেয় কর ✓'
    expect(buildMask(text, NO_CHOICES).maskedText).toBe('😀 PAN: [PAN_1]\r\n\r\nদেয় কর ✓')
  })
})
