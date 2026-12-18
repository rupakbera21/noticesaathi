import { extractWithRules, crossCheckExtractions } from './ruleBasedExtract'
import { ExtractedNotice } from '../../schemas/notice'

describe('Rule-Based Notice Extractor', () => {
  const sampleAsmt10Text = `
    FORM GST ASMT-10
    [See rule 99(1)]
    Notice for intimating discrepancies in the return after scrutiny
    Reference No: ASMT10/2024/78219
    Date: 15/10/2024
    GSTIN: 27AABCU9603R1ZN
    Legal Name: M/s Bharat Traders
    
    This is to intimate that scrutiny of your return for tax period April 2023 to March 2024
    under Section 61 of the CGST Act, 2017 read with Rule 99 has revealed discrepancies.
    
    Tax: Rs 48,500
    Interest: Rs 4,210
    Penalty: Rs 0
    Total Demand: Rs 52,710
    
    You are hereby requested to furnish an explanation within 30 days of receipt of this notice.
  `

  it('correctly extracts ASMT-10 scrutiny notice fields', () => {
    const res = extractWithRules(sampleAsmt10Text)
    expect(res.detectedNoticeType).toBe('ASMT_10_SCRUTINY')
    expect(res.detectedGstin).toBe('27AABCU9603R1ZN')
    expect(res.detectedSections).toContain('Section 61')
    expect(res.detectedRules).toContain('Rule 99')
    expect(res.detectedForms).toContain('ASMT-10')
    expect(res.replyDaysAllowed).toBe(30)
    expect(res.detectedTaxAmount).toBe(48500)
    expect(res.detectedTotalAmount).toBe(52710)
    expect(res.hasFraudAllegations).toBe(false)
  })

  it('detects fraud allegations in Section 74 DRC-01 notices', () => {
    const fraudText = `
      FORM GST DRC-01
      Show Cause Notice under Section 74 of the CGST Act, 2017.
      It appears that tax has not been paid by reason of fraud and wilful misstatement of facts with intent to evade tax.
      Demand: Rs 150000
    `
    const res = extractWithRules(fraudText)
    expect(res.detectedNoticeType).toBe('DRC_01_DEMAND_FRAUD')
    expect(res.hasFraudAllegations).toBe(true)
    expect(res.detectedSections).toContain('Section 74')
  })

  it('detects GSTR-3A non-filer and REG-17 cancellation notices', () => {
    const gstr3a = extractWithRules(
      'FORM GST GSTR-3A under Section 46 for failure to furnish return within 15 days.'
    )
    expect(gstr3a.detectedNoticeType).toBe('GSTR_3A_NON_FILER')
    expect(gstr3a.replyDaysAllowed).toBe(15)

    const reg17 = extractWithRules(
      'FORM GST REG-17 Show Cause Notice for cancellation of registration under Section 29.'
    )
    expect(reg17.detectedNoticeType).toBe('REG_17_REGISTRATION_CANCEL')

    const rfd08 = extractWithRules('FORM GST RFD-08 Notice for rejection of refund application.')
    expect(rfd08.detectedNoticeType).toBe('RFD_08_REFUND_SCN')
  })

  it('crossCheckExtractions flags discrepancies when values disagree', () => {
    const ruleRes = extractWithRules(sampleAsmt10Text)
    const modelNotice: ExtractedNotice = {
      noticeType: 'OTHER_GST_NOTICE', // Discrepancy
      noticeTypeDescription: 'Other',
      issuingAuthority: 'CGST',
      taxpayerGstin: '29ABCDE1234F1Z5', // Discrepancy with 27AABCU9603R1ZN
      taxpayerTradeName: 'Bharat Traders',
      noticeReferenceNumber: 'ASMT10',
      noticeDate: '2024-10-15',
      taxPeriod: '2023-24',
      sectionsCited: ['Section 61'],
      rulesCited: ['Rule 99'],
      formsCited: ['ASMT-10'],
      taxDemand: 80000, // Discrepancy with 48500
      interestDemand: 4210,
      penaltyDemand: 0,
      otherDemand: 0,
      totalStatedDemand: 52710,
      replyDeadlineDate: '2024-11-15',
      replyDaysAllowed: 15, // Discrepancy (rules found 30)
      documentsRequested: [],
      statedGrounds: [],
      allegationsOfFraudOrWilfulSuppression: false,
      extractionConfidence: 0.9,
    }

    const flags = crossCheckExtractions(modelNotice, ruleRes)
    expect(flags.length).toBe(4)
    expect(flags.some(f => f.field === 'noticeType')).toBe(true)
    expect(flags.some(f => f.field === 'taxpayerGstin')).toBe(true)
    expect(flags.some(f => f.field === 'replyDaysAllowed')).toBe(true)
    expect(flags.some(f => f.field === 'taxDemand')).toBe(true)
  })
})

it('uses a manually masked GSTIN only after its label', () => {
  const text = 'Legal Name: [HIDDEN_1]\nGSTIN: [HIDDEN_2]\nReply deadline: 15/12/2026'
  expect(extractWithRules(text)).toMatchObject({
    detectedGstin: '[HIDDEN_2]',
    detectedExplicitDeadline: '15/12/2026',
  })
})

describe('classification and fraud context', () => {
  it('handles negated fraud phrases including "without any allegation of fraud or wilful suppression"', () => {
    const cases = [
      'FORM GST DRC-01\nShow Cause Notice under Section 73 without any allegation of fraud or wilful suppression.',
      'FORM GST DRC-01\nSection 73 notice. No fraud is alleged and there is no wilful misstatement.',
      'FORM GST DRC-01\nProceedings not involving fraud or suppression of facts.',
    ]
    for (const text of cases) {
      const r = extractWithRules(text)
      expect(r.detectedNoticeType).toBe('DRC_01_DEMAND_NON_FRAUD')
      expect(r.hasFraudAllegations).toBe(false)
      expect(r.deniedFraud).toBe(true)
    }
  })

  it('preserves positive department fraud allegation even when taxpayer denial appears in same notice', () => {
    const a = extractWithRules(
      'FORM GST DRC-01\nAlthough the taxpayer contended that there was no fraud, the department alleges wilful misstatement with intent to evade tax.'
    )
    expect(a.detectedNoticeType).toBe('DRC_01_DEMAND_FRAUD')
    expect(a.hasFraudAllegations).toBe(true)

    const b = extractWithRules(
      'FORM GST DRC-01\nThe department alleges suppression of facts. The taxpayer denied fraud.'
    )
    expect(b.detectedNoticeType).toBe('DRC_01_DEMAND_FRAUD')
    expect(b.hasFraudAllegations).toBe(true)
  })

  it('prioritises document own form over quoted prior notices and does not let boilerplate "demand" override OTHER_GST_NOTICE', () => {
    const drc01a = extractWithRules(
      'FORM GST DRC-01A\nWith reference to earlier scrutiny in ASMT-10, tax is ascertained under Section 73(5).'
    )
    expect(drc01a.detectedNoticeType).toBe('DRC_01A')

    const drc01 = extractWithRules(
      'FORM GST DRC-01\nFollowing earlier ASMT-10 scrutiny, notice is issued under Section 73.'
    )
    expect(drc01.detectedNoticeType).toBe('DRC_01_DEMAND_NON_FRAUD')

    const summons = extractWithRules(
      'SUMMONS TO APPEAR\nUnder Section 70 of the CGST Act, 2017.\nDemand Particulars: No demand is quantified.'
    )
    expect(summons.detectedNoticeType).toBe('OTHER_GST_NOTICE')
  })

  it('extracts plural section and rule lists without turning years or amounts into citations', () => {
    const r = extractWithRules(
      'Notice under Sections 46 and 62 of CGST Act, 2017 read with Rules 68 and 99(1). Tax: Rs 42,000.'
    )
    expect(r.detectedSections).toEqual(['Section 46', 'Section 62'])
    expect(r.detectedRules).toEqual(['Rule 68', 'Rule 99(1)'])
  })

  it('handles officer found no fraud, taxpayer claimed by fraud, and other than fraud accurately', () => {
    const officerNoFraud = extractWithRules('FORM GST DRC-01\nThe proper officer found no fraud.')
    expect(officerNoFraud.hasFraudAllegations).toBe(false)
    expect(officerNoFraud.detectedNoticeType).toBe('DRC_01_DEMAND_NON_FRAUD')

    const deptNoFraud = extractWithRules('FORM GST DRC-01\nThe department found no fraud.')
    expect(deptNoFraud.hasFraudAllegations).toBe(false)
    expect(deptNoFraud.detectedNoticeType).toBe('DRC_01_DEMAND_NON_FRAUD')

    const claimedItcFraud = extractWithRules(
      'FORM GST DRC-01\nThe taxpayer claimed an input tax credit by fraud.'
    )
    expect(claimedItcFraud.hasFraudAllegations).toBe(true)
    expect(claimedItcFraud.detectedNoticeType).toBe('DRC_01_DEMAND_FRAUD')

    const otherThanFraud = extractWithRules(
      'FORM GST DRC-01\nTax short paid for reasons other than fraud.'
    )
    expect(otherThanFraud.hasFraudAllegations).toBe(false)
    expect(otherThanFraud.detectedNoticeType).toBe('DRC_01_DEMAND_NON_FRAUD')

    const taxpayerDeniedOnly = extractWithRules('FORM GST DRC-01\nThe taxpayer denied fraud.')
    expect(taxpayerDeniedOnly.hasFraudAllegations).toBe(false)
  })

  it('preserves spaced child citations, unsupported section/rule numbers, and ASMT-11 without losing ASMT-10', () => {
    const spaced = extractWithRules('Section 61 (2) and Rule 99 (2) and Section 16 (2) (aa).')
    expect(spaced.detectedSections).toEqual(['Section 61(2)', 'Section 16(2)(aa)'])
    expect(spaced.detectedRules).toEqual(['Rule 99(2)'])

    const unsupported = extractWithRules(
      'Section 73(5) of CGST Act. Under Section 735 and Rule 888 and Section 999.'
    )
    expect(unsupported.detectedSections).toEqual(['Section 73(5)', 'Section 735', 'Section 999'])
    expect(unsupported.detectedRules).toEqual(['Rule 888'])

    const asmt = extractWithRules(
      'FORM GST ASMT-10\nReply in FORM GST ASMT-11 within 30 days of receipt.'
    )
    expect(asmt.detectedNoticeType).toBe('ASMT_10_SCRUTINY')
    expect(asmt.detectedForms).toEqual(['ASMT-10', 'ASMT-11'])
  })
})
