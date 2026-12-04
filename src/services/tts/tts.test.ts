import { chunkSpeechText, escapeSsml, normalizeSpeechText } from './index'

describe('normalizeSpeechText', () => {
  it.each([
    ['₹5 lakh.', '5 lakh rupees.'],
    ['INR 1.5 crore.', '1.5 crore rupees.'],
    ['₹500', '500 rupees'],
  ])('places the currency unit after the full amount in %s', (input, expected) => {
    expect(normalizeSpeechText(input, 'en')).toBe(expected)
  })

  it('normalizes rupee amounts, dates, percentages, forms, and abbreviations in English', () => {
    const input =
      '**Notice Summary:** This ASMT-10 notice under §61 cites GSTIN [GSTIN_1] and PAN [PAN_1]. Total demand is ₹5,27,100 with 18% interest. Issue date: 2026-03-15. Check your deadline with a CA.'
    const out = normalizeSpeechText(input, 'en')

    expect(out).not.toContain('**')
    expect(out).not.toContain('§')
    expect(out).toContain('A S M T 10')
    expect(out).toContain('Section 61')
    expect(out).toContain('G S T I N G S T I N hidden')
    expect(out).toContain('P A N P A N hidden')
    expect(out).toContain('5,27,100 rupees')
    expect(out).toContain('18 percent')
    expect(out).toContain('15 March 2026')
    expect(out).toContain('Check your deadline with a C A.')
  })

  it('normalizes Hindi explanations with Devanagari numerals and placeholders', () => {
    const input =
      'यह DRC-01 नोटिस [NAME_1] के लिए है। कुल मांग ₹48,500 और 18% ब्याज है। अंतिम तिथि 15/03/2026 है।'
    const out = normalizeSpeechText(input, 'hi')

    expect(out).toContain('D R C 01')
    expect(out).toContain('नाम छिपाया गया है')
    expect(out).toContain('48,500 रुपये')
    expect(out).toContain('18 प्रतिशत')
    expect(out).toContain('15 मार्च 2026')
  })

  it('normalizes Bengali explanations with Bengali numerals and placeholders', () => {
    const input = 'এই GSTR-3A নোটিশটি [ADDRESS_1] এর জন্য। মোট দাবি ₹৫২,৭১০ এবং ১৮% সুদ।'
    const out = normalizeSpeechText(input, 'bn')

    expect(out).toContain('G S T R 3 A')
    expect(out).toContain('ঠিকানা গোপন করা হয়েছে')
    expect(out).toContain('৫২,৭১০ টাকা')
    expect(out).toContain('১৮ শতাংশ')
  })

  it('preserves uncertainty and does not invent deadlines', () => {
    const input = 'Reply deadline is uncertain. Check your deadline on the original notice.'
    const out = normalizeSpeechText(input, 'en')
    expect(out).toBe('Reply deadline is uncertain. Check your deadline on the original notice.')
  })

  it('escapes untrusted SSML characters safely', () => {
    expect(escapeSsml(`<speak>Amount & "test" 'ok'</speak>`)).toBe(
      '&lt;speak&gt;Amount &amp; &quot;test&quot; &apos;ok&apos;&lt;/speak&gt;'
    )
  })
})

describe('chunkSpeechText', () => {
  it('returns single chunk for short text', () => {
    expect(chunkSpeechText('Short explanation.', 100)).toEqual(['Short explanation.'])
  })

  it('splits long text at sentence boundaries without dropping or duplicating content', () => {
    const s1 = 'First sentence about GST notice.'
    const s2 = 'Second sentence with demand 50,000 rupees.'
    const s3 = 'Third sentence advising CA review.'
    const full = `${s1} ${s2} ${s3}`

    const chunks = chunkSpeechText(full, 45, 5)
    expect(chunks.length).toBe(3)
    expect(chunks[0]).toBe(s1)
    expect(chunks[1]).toBe(s2)
    expect(chunks[2]).toBe(s3)
  })

  it('throws if text exceeds maxChunks limit', () => {
    const long = 'Word '.repeat(200)
    expect(() => chunkSpeechText(long, 50, 3)).toThrow(/chunk limit/)
  })
})
