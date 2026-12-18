import { z } from 'zod'

export const NoticeTypeSchema = z.enum([
  'ASMT_10_SCRUTINY', // Scrutiny of Returns (Section 61, Rule 99)
  'DRC_01_DEMAND_NON_FRAUD', // SCN for demand (Section 73)
  'DRC_01_DEMAND_FRAUD', // SCN for demand - fraud/wilful misstatement (Section 74)
  'GSTR_3A_NON_FILER', // Notice to return defaulters (Section 46, Rule 68)
  'REG_17_REGISTRATION_CANCEL', // Show cause notice for cancellation of registration (Section 29)
  'RFD_08_REFUND_SCN', // Show cause notice for rejection of refund claim (Section 54)
  'DRC_01A',
  'OTHER_GST_NOTICE', // Other official GST communications
])

export type NoticeType = z.infer<typeof NoticeTypeSchema>

// A 25,000-character notice can contain more than 32 distinct citations.
// Even the shortest recognized citation (e.g. Sec1) needs at least four
// characters plus a separator, so this cap covers the analyzer's input.
const MAX_CITATIONS = 5000

export const ExtractedNoticeSchema = z.object({
  noticeType: NoticeTypeSchema,
  noticeTypeDescription: z.string().max(500),
  issuingAuthority: z.string().max(500).nullable().default(null),
  taxpayerGstin: z.string().max(500).nullable().default(null),
  taxpayerTradeName: z.string().max(500).nullable().default(null),
  noticeReferenceNumber: z.string().max(500).nullable().default(null),
  noticeDate: z.string().max(500).nullable().default(null), // ISO YYYY-MM-DD or raw
  serviceDate: z.string().max(500).nullable().optional(), // Date of service if specified
  taxPeriod: z.string().max(500).nullable().default(null), // e.g. "April 2024 to June 2024"
  sectionsCited: z.array(z.string().max(500)).max(MAX_CITATIONS).default([]), // e.g. ["Section 61", "Section 50"]
  rulesCited: z.array(z.string().max(500)).max(MAX_CITATIONS).default([]), // e.g. ["Rule 99"]
  formsCited: z.array(z.string().max(500)).max(32).default([]), // e.g. ["ASMT-10", "GSTR-3B"]

  // Financial amounts in INR
  taxDemand: z.number().nonnegative().nullable().default(null),
  interestDemand: z.number().nonnegative().nullable().default(null),
  penaltyDemand: z.number().nonnegative().nullable().default(null),
  otherDemand: z.number().nonnegative().nullable().default(null),
  totalStatedDemand: z.number().nonnegative().nullable().default(null),

  // Deadline information
  replyDeadlineDate: z.string().max(500).nullable().default(null), // ISO YYYY-MM-DD
  replyDaysAllowed: z.number().int().positive().nullable().default(null),
  isReceiptBased: z.boolean().optional(),

  // Requirements & Allegations
  documentsRequested: z.array(z.string().max(500)).max(32).default([]),
  statedGrounds: z.array(z.string().max(500)).max(32).default([]),
  allegationsOfFraudOrWilfulSuppression: z.boolean().default(false),
  extractionConfidence: z.number().min(0).max(1).nullable().default(null),
  amountSources: z
    .record(
      z.string().regex(/^(taxDemand|interestDemand|penaltyDemand|otherDemand|totalStatedDemand)$/),
      z.object({ status: z.enum(['stated', 'absent', 'uncertain']), phrase: z.string().max(256) })
    )
    .optional(),
  suggestedDocuments: z.array(z.string().max(500)).max(32).optional(),
  fraudStatus: z.enum(['alleged', 'denied', 'unknown']).optional(),
  resolvedDeadline: z
    .object({
      status: z.enum(['explicit', 'derived', 'uncertain']),
      date: z.string().max(40).nullable(),
      reason: z
        .enum(['conflicting_deadlines', 'missing_service_date', 'missing_dates', 'invalid_date'])
        .optional(),
    })
    .optional(),
  hasConflictingDeadlines: z.boolean().optional(),
  hasInvalidDeadlineDate: z.boolean().optional(),
  deadlinePhrase: z.string().max(512).nullable().optional(),
  relativeDeadlinePhrase: z.string().max(512).nullable().optional(),
  rawNoticeSnippet: z.string().max(20000).optional(),
})

export type ExtractedNotice = z.infer<typeof ExtractedNoticeSchema>

export const StatutoryGroundSchema = z.object({
  provision: z.string(),
  explanation: z.string(),
})

export const DraftReplySchema = z.object({
  noticeReference: z.string().max(500).nullable(),
  taxpayerGstin: z.string().max(500).nullable(),
  taxpayerName: z.string().max(500).nullable(),
  issuingAuthority: z.string().max(500).nullable(),
  dateOfReply: z.string(),
  subject: z.string(),
  openingStatement: z.string(),
  factualSubmissions: z.array(z.string()),
  statutoryGrounds: z.array(StatutoryGroundSchema),
  enclosedDocuments: z.array(z.string()),
  prayerOrReliefSought: z.string(),
  caEscalationWarning: z.string().max(500).nullable(),
  fullReplyText: z.string(),
})

export type DraftReply = z.infer<typeof DraftReplySchema>
