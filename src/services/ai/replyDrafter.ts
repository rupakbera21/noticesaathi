import { ExtractedNotice, DraftReply } from '@/schemas/notice'
import { evaluateEscalation } from '@/domain/escalation'
export class ReplyDrafter {
  async generateReply(
    notice: ExtractedNotice,
    _references: string,
    userNotes?: string
  ): Promise<DraftReply> {
    const subject = 'Reply to Notice ' + (notice.noticeReferenceNumber ?? '[notice reference]')
    const issuingAuthority = notice.issuingAuthority ?? '[issuing authority]'
    const warning = evaluateEscalation(notice).shouldEscalate
      ? 'Review with a Chartered Accountant before submission.'
      : null
    const submissions = [userNotes?.trim() || '[Add confirmed taxpayer facts here]']
    const openingStatement =
      'Notice allegations (not admissions): ' +
      (notice.statedGrounds.join('; ') || '[verify against original notice]')
    const fullReplyText = [
      'DRAFT — requires factual review',
      warning,
      'To: ' + issuingAuthority,
      subject,
      openingStatement,
      deadlineLine(notice),
      'Taxpayer response:',
      ...submissions,
      'Attachments: [list only documents actually enclosed]',
      notice.taxpayerTradeName ?? '[signatory]',
    ]
      .filter(Boolean)
      .join('\n\n')
    return {
      noticeReference: notice.noticeReferenceNumber,
      taxpayerGstin: notice.taxpayerGstin,
      taxpayerName: notice.taxpayerTradeName,
      issuingAuthority,
      dateOfReply: new Date().toISOString().slice(0, 10),
      subject,
      openingStatement,
      factualSubmissions: submissions,
      statutoryGrounds: [],
      enclosedDocuments: [],
      prayerOrReliefSought: '[Specify request]',
      caEscalationWarning: warning,
      fullReplyText,
    }
  }
}

function deadlineLine(notice: ExtractedNotice) {
  const deadline = notice.resolvedDeadline
  if (notice.hasConflictingDeadlines || deadline?.reason === 'conflicting_deadlines') {
    return 'Reply deadline: uncertain — multiple reply deadlines found; verify the applicable date on the original notice or consult your CA.'
  }
  if (!deadline && notice.replyDeadlineDate) {
    return 'Reply deadline: uncertain; reported date: ' + notice.replyDeadlineDate
  }
  if (deadline?.status === 'uncertain') {
    return 'Reply deadline: uncertain — verify against original notice.'
  }
  const status = deadline?.status ?? 'uncertain'
  const parts = [status, deadline?.date, notice.deadlinePhrase].filter(Boolean)
  return `Reply deadline: ${parts.join(' ')}`
}
