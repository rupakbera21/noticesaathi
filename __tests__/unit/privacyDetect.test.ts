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

describe('contextual and formatted identifier regressions', () => {
  it('detects recipient To blocks with name and multi-line address without commas', () => {
    const text = [
      'To,',
      'Crescent Mock Industries',
      '42 Sample Avenue',
      'Ahmedabad 380001',
      'GSTIN 24TESTU1234A1Z5',
      'Subject: scrutiny under Section 61.',
    ].join('\n')
    expect(found(text)).toEqual([
      'NAME=Crescent Mock Industries',
      'ADDRESS=42 Sample Avenue',
      'ADDRESS=Ahmedabad 380001',
      'GSTIN=24TESTU1234A1Z5',
    ])
  })

  it('detects names after honorifics, Issued by, Yours faithfully, and labels without colons', () => {
    const text = [
      'Served on Shri Vikram Sample, proprietor, and Ms Anita Dummy.',
      'Legal Name Horizon Mock Works',
      'Issued by K. P. Tester, Superintendent.',
      'Yours faithfully,',
      'Rohan Placeholder',
    ].join('\n')
    expect(found(text)).toEqual([
      'NAME=Vikram Sample',
      'NAME=Anita Dummy',
      'NAME=Horizon Mock Works',
      'NAME=K. P. Tester',
      'NAME=Rohan Placeholder',
    ])
  })

  it('detects spaced GSTIN, hyphenated PAN, and obfuscated email', () => {
    const text = 'GSTIN: 07 TESTU 1234H 1Z1\nPAN: TESTU-1234-H\nEmail: user (at) mail.example'
    expect(found(text)).toEqual([
      'GSTIN=07 TESTU 1234H 1Z1',
      'PAN=TESTU-1234-H',
      'EMAIL=user (at) mail.example',
    ])
  })

  it('detects STD landline and international phone numbers without masking amounts', () => {
    const text = 'Call (022) 4000 0000 or +44 20 7000 0000. Tax: Rs 4,000.'
    expect(found(text)).toEqual(['PHONE=(022) 4000 0000', 'PHONE=+44 20 7000 0000'])
  })

  it('detects pipe-delimited table names/addresses and landmark multi-line addresses', () => {
    const text = [
      'Particulars | Details',
      'Trade Name | Amber Test Mart',
      'Address | 9 Grid Street, Pune',
      'Registered Address: Flat 4 Sample Towers',
      'Behind Central Park',
      'Jaipur 302001',
      'Tax: Rs 11,000',
    ].join('\n')
    expect(found(text)).toEqual([
      'NAME=Amber Test Mart',
      'ADDRESS=9 Grid Street, Pune',
      'ADDRESS=Flat 4 Sample Towers',
      'ADDRESS=Behind Central Park',
      'ADDRESS=Jaipur 302001',
    ])
  })

  it('stays fast on 25,000-character inputs and malformed repeated sequences', () => {
    const chunk =
      'FORM GST ASMT-10 Legal Name: M/s Sample Traders GSTIN: 07TESTU1234H1Z1 Tax: Rs 10,000.\n'
    const big = chunk.repeat(Math.ceil(25000 / chunk.length)).slice(0, 25000)
    const malformed = 'Legal Name ' + 'A'.repeat(5000) + ' ' + '1234 '.repeat(2000)
    const t0 = performance.now()
    buildMask(big)
    buildMask(malformed)
    const elapsed = performance.now() - t0
    expect(elapsed).toBeLessThan(500)
  })

  it('preserves fraud allegation and tax amount after To, recipient name', () => {
    const text = [
      'FORM GST DRC-01',
      'To,',
      'Neel Traders',
      'The department alleges fraud and wilful suppression of facts.',
      'Tax: Rs 1,000',
    ].join('\n')
    const masked = buildMask(text).maskedText
    expect(masked).not.toContain('Neel Traders')
    expect(masked).toContain('The department alleges fraud and wilful suppression of facts.')
    expect(masked).toContain('Tax: Rs 1,000')
  })

  it('preserves conflicting reply instructions after To, recipient name', () => {
    const text = [
      'FORM GST ASMT-10',
      'To,',
      'Neel Traders',
      'You are directed to submit your reply by 15/01/2026.',
      'Reply deadline: 28/01/2026',
    ].join('\n')
    const masked = buildMask(text).maskedText
    expect(masked).not.toContain('Neel Traders')
    expect(masked).toContain('You are directed to submit your reply by 15/01/2026.')
    expect(masked).toContain('Reply deadline: 28/01/2026')
  })
})
