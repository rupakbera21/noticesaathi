/**
 * IST (Indian Standard Time, UTC+05:30) Date Arithmetic Engine.
 * Pure functions with injected clock for deterministic testing.
 */

export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000

const SHORT_MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
]
const FULL_MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

/**
 * Returns current Date in IST, using an optional injected clock.
 */
export function nowInIST(clock: () => Date = () => new Date()): Date {
  const utcNow = clock()
  return new Date(utcNow.getTime() + IST_OFFSET_MS)
}

/**
 * Parses an ISO date string (YYYY-MM-DD), DD/MM/YYYY, DD-MM-YYYY, or DD MMM(MMMM) YYYY into an IST Date object.
 */
export function parseDateIST(dateStr: string): Date {
  const value = dateStr?.trim()
  if (!value) throw new Error('Unable to parse date string')
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value)
  if (local) return calendar(Number(local[3]), Number(local[2]), Number(local[1]))
  const iso = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(value)
  if (iso) return calendar(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  const named = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(value)
  if (named) {
    const mon = named[2]!.toLowerCase()
    const shortIdx = SHORT_MONTHS.indexOf(mon)
    const fullIdx = FULL_MONTHS.indexOf(mon)
    const monthNum = shortIdx !== -1 ? shortIdx + 1 : fullIdx !== -1 ? fullIdx + 1 : -1
    if (monthNum !== -1) return calendar(Number(named[3]), monthNum, Number(named[1]))
  }
  throw new Error('Unable to parse date string')
}

function calendar(year: number, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error('Invalid calendar date')
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error('Invalid calendar date')
  }
  return date
}

/**
 * Adds an integer number of calendar days to an IST date.
 */
export function addDaysIST(baseDate: Date, days: number): Date {
  const result = new Date(baseDate.getTime())
  result.setUTCDate(result.getUTCDate() + days)
  return result
}

/**
 * Calculates calendar days between two dates (toDate - fromDate).
 */
export function daysBetweenIST(fromDate: Date, toDate: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000
  const utc1 = Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth(), fromDate.getUTCDate())
  const utc2 = Date.UTC(toDate.getUTCFullYear(), toDate.getUTCMonth(), toDate.getUTCDate())
  return Math.floor((utc2 - utc1) / msPerDay)
}

/**
 * Computes remaining calendar days from now (in IST) until deadline.
 */
export function getRemainingDaysIST(deadline: Date, clock: () => Date = () => new Date()): number {
  const now = nowInIST(clock)
  return daysBetweenIST(now, deadline)
}

/**
 * Formats a date in standard Indian format (DD MMM YYYY, e.g. "15 Dec 2024").
 */
export function formatDateIST(date: Date): string {
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ]
  const day = String(date.getUTCDate()).padStart(2, '0')
  const month = months[date.getUTCMonth()] ?? ''
  const year = date.getUTCFullYear()
  return `${day} ${month} ${year}`
}

export type DeadlineUncertaintyReason =
  'conflicting_deadlines' | 'missing_service_date' | 'missing_dates' | 'invalid_date'

export interface DeadlineResolution {
  status: 'explicit' | 'derived' | 'uncertain'
  deadlineDate: Date | null
  formattedDate: string | null
  remainingDays: number | null
  isExpired: boolean
  message: string
  reason?: DeadlineUncertaintyReason
}

export const CONFLICTING_DEADLINE_MESSAGE =
  'Multiple reply deadlines found. Please verify the applicable date on your notice or consult your CA.'

function uncertainResolution(
  reason: DeadlineUncertaintyReason,
  message = 'Check the deadline on your notice'
): DeadlineResolution {
  return {
    status: 'uncertain',
    deadlineDate: null,
    formattedDate: null,
    remainingDays: null,
    isExpired: false,
    message,
    reason,
  }
}

function resolveExplicitDeadline(rawDate: string, clock: () => Date): DeadlineResolution | null {
  try {
    const deadlineDate = parseDateIST(rawDate)
    const remainingDays = getRemainingDaysIST(deadlineDate, clock)
    const isExpired = remainingDays < 0
    return {
      status: 'explicit',
      deadlineDate,
      formattedDate: formatDateIST(deadlineDate),
      remainingDays,
      isExpired,
      message: isExpired
        ? `Response Expired (${formatDateIST(deadlineDate)})`
        : `${remainingDays} Days Left (${formatDateIST(deadlineDate)})`,
    }
  } catch {
    return null
  }
}

function resolveDerivedDeadline(
  startDateStr: string,
  replyDays: number,
  clock: () => Date
): DeadlineResolution | null {
  try {
    const startDate = parseDateIST(startDateStr)
    const deadlineDate = addDaysIST(startDate, replyDays)
    const remainingDays = getRemainingDaysIST(deadlineDate, clock)
    const isExpired = remainingDays < 0
    return {
      status: 'derived',
      deadlineDate,
      formattedDate: formatDateIST(deadlineDate),
      remainingDays,
      isExpired,
      message: isExpired
        ? `Response Expired (${formatDateIST(deadlineDate)})`
        : `${remainingDays} Days Left (${formatDateIST(deadlineDate)})`,
    }
  } catch {
    return null
  }
}

/**
 * Resolves the statutory deadline for a GST notice without inventing fallback dates.
 * - 'explicit': Stated explicitly on the notice.
 * - 'derived': Stated reply window (e.g. 30 days) from date of service or notice date.
 * - 'uncertain': Missing dates or windows, conflicting data, or invalid dates; prompts user to check the notice.
 */
function explicitConflictsWithDerived(
  notice: {
    noticeDate?: string | null
    serviceDate?: string | null
    replyDaysAllowed?: number | null
    isReceiptBased?: boolean
  },
  explicitDate: Date,
  clock: () => Date
): boolean {
  if (!notice.replyDaysAllowed || notice.replyDaysAllowed <= 0) return false
  const anchorStr = notice.isReceiptBased
    ? notice.serviceDate
    : notice.serviceDate || notice.noticeDate
  if (!anchorStr) return false
  const derived = resolveDerivedDeadline(anchorStr, notice.replyDaysAllowed, clock)
  return Boolean(derived?.deadlineDate && daysBetweenIST(explicitDate, derived.deadlineDate) !== 0)
}

function resolveExplicitBranch(
  notice: Parameters<typeof resolveNoticeDeadline>[0],
  clock: () => Date
): DeadlineResolution {
  const explicit = resolveExplicitDeadline(notice.replyDeadlineDate!, clock)
  if (!explicit || !explicit.deadlineDate) return uncertainResolution('invalid_date')
  if (explicitConflictsWithDerived(notice, explicit.deadlineDate, clock)) {
    return uncertainResolution('conflicting_deadlines', CONFLICTING_DEADLINE_MESSAGE)
  }
  return explicit
}

function resolveDerivedBranch(
  notice: Parameters<typeof resolveNoticeDeadline>[0],
  clock: () => Date
): DeadlineResolution {
  const startDateStr = notice.serviceDate || (!notice.isReceiptBased ? notice.noticeDate : null)
  if (startDateStr && notice.replyDaysAllowed && notice.replyDaysAllowed > 0) {
    return (
      resolveDerivedDeadline(startDateStr, notice.replyDaysAllowed, clock) ??
      uncertainResolution('missing_dates')
    )
  }
  return uncertainResolution('missing_dates')
}

export function resolveNoticeDeadline(
  notice: {
    noticeDate?: string | null
    serviceDate?: string | null
    replyDeadlineDate?: string | null
    replyDaysAllowed?: number | null
    isReceiptBased?: boolean
    hasConflictingDeadlines?: boolean
    hasInvalidDeadlineDate?: boolean
  },
  clock: () => Date = () => new Date()
): DeadlineResolution {
  if (notice.hasConflictingDeadlines) {
    return uncertainResolution('conflicting_deadlines', CONFLICTING_DEADLINE_MESSAGE)
  }
  if (notice.replyDeadlineDate) return resolveExplicitBranch(notice, clock)
  if (notice.hasInvalidDeadlineDate) return uncertainResolution('invalid_date')
  if (notice.isReceiptBased && !notice.serviceDate)
    return uncertainResolution('missing_service_date')
  return resolveDerivedBranch(notice, clock)
}

/**
 * Centralised anchor determination for a notice's reply window, preserving
 * `relativeDeadlinePhrase` independently of the explicit `deadlinePhrase`.
 */
export function resolveDeadlineAnchor(notice: {
  deadlinePhrase?: string | null
  relativeDeadlinePhrase?: string | null
  isReceiptBased?: boolean
}) {
  const phrase = notice.relativeDeadlinePhrase ?? notice.deadlinePhrase ?? ''
  const issueAnchor =
    /\b(?:from|of)\s+(?:the\s+)?(?:date of (?:this |the )?notice|issue date|date of issue)\b/i.test(
      phrase
    )
  const receiptAnchor = /\b(?:from|of)\s+(?:the\s+)?(?:date of\s+)?(?:receipt|service)\b/i.test(
    phrase
  )
  return {
    issueAnchor,
    receiptAnchor,
    effectiveReceiptBased: receiptAnchor && !issueAnchor,
    isReceiptBased: receiptAnchor || Boolean(notice.isReceiptBased && !issueAnchor),
  }
}

/**
 * Authoritative deadline resolution for extracted notices, aligning anchor rules
 * across the API handler, evaluation suite, and downstream exports.
 */
export function resolveAnalysisDeadline(
  notice: {
    noticeDate?: string | null
    serviceDate?: string | null
    replyDeadlineDate?: string | null
    replyDaysAllowed?: number | null
    deadlinePhrase?: string | null
    relativeDeadlinePhrase?: string | null
    isReceiptBased?: boolean
    hasConflictingDeadlines?: boolean
    hasInvalidDeadlineDate?: boolean
  },
  clock: () => Date = () => new Date()
): DeadlineResolution {
  const anchor = resolveDeadlineAnchor(notice)

  return resolveNoticeDeadline(
    {
      ...notice,
      noticeDate: anchor.issueAnchor && !anchor.receiptAnchor ? notice.noticeDate : null,
      serviceDate: anchor.effectiveReceiptBased ? notice.serviceDate : null,
      isReceiptBased: anchor.isReceiptBased,
    },
    clock
  )
}
