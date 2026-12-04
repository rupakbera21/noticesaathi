import { ExtractedNotice, NoticeType } from '@/schemas/notice'
import { EscalationResult } from './escalation'
import { TotalsConsistencyResult } from './totals'

export interface ExportCitation {
  id: string
  identifier: string
  title: string
  contentSnippet: string
  sourceUrl: string
  authority: string
}

export interface DeadlineSnapshot {
  status?: 'explicit' | 'derived' | 'uncertain'
  formattedDate: string | null
  remainingDays: number | null
  isExpired: boolean
  message?: string
}

export interface ExportAnalysisInput {
  notice: ExtractedNotice
  totals: TotalsConsistencyResult
  escalation: EscalationResult
  citations: ExportCitation[]
  explanation: string
  deadline: DeadlineSnapshot
  orchestration?: {
    providerUsed: string
    discrepancyFlags: { message: string }[]
    grounding: { unverifiedCitations: string[] }
  }
}

export interface PersonalDetailsReview {
  taxpayerTradeName: string
  taxpayerGstin: string
  noticeReferenceNumber: string
  issuingAuthority: string
  noticeDate: string
  serviceDate: string
  taxPeriod: string
  maskSensitiveFields: boolean
}

export interface ChecklistItem {
  id: string
  label: string
  source: 'Requested in notice' | 'Recommended' | 'Escalation' | 'Added by user'
  checked: boolean
}

export interface ExportAmountRow {
  label: string
  amount: number | null
  formatted: string
  status: 'stated' | 'absent' | 'uncertain'
}

export interface ExportSummaryData {
  generatedAtIso: string
  personalDetails: PersonalDetailsReview
  noticeDetails: {
    noticeType: NoticeType
    noticeTypeDescription: string
    processingProvider: string
    fraudStatusLabel: string
    statedGrounds: string[]
    discrepancyFlags: string[]
  }
  statedAmounts: {
    rows: ExportAmountRow[]
    totalsConsistent: boolean
    totalsNote: string
    uncertainties: string[]
  }
  deadline: {
    status: 'explicit' | 'derived' | 'uncertain'
    formattedDate: string | null
    remainingDays: number | null
    isExpired: boolean
    summaryLabel: string
    replyDaysAllowed: number | null
    isReceiptBased: boolean
    deadlinePhrase: string | null
    uncertainties: string[]
  }
  explanation: string
  citations: {
    sectionsCited: string[]
    rulesCited: string[]
    formsCited: string[]
    references: ExportCitation[]
    unverifiedCitations: string[]
  }
  escalation: EscalationResult
  documentChecklist: ChecklistItem[]
  questionsForCa: string[]
  draftReplyText: string
}
