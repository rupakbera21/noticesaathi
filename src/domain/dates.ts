/**
 * IST (Indian Standard Time, UTC+05:30) Date Arithmetic Engine.
 * Pure functions with injected clock for deterministic testing.
 */

export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000

/**
 * Returns current Date in IST, using an optional injected clock.
 */
export function nowInIST(clock: () => Date = () => new Date()): Date {
  const utcNow = clock()
  return new Date(utcNow.getTime() + IST_OFFSET_MS)
}

/**
 * Parses an ISO date string (YYYY-MM-DD) or DD/MM/YYYY into an IST Date object.
 */
export function parseDateIST(dateStr: string): Date {
  const value = dateStr?.trim()
  const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value)
  if (local) return calendar(Number(local[3]), Number(local[2]), Number(local[1]))
  const iso = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(value)
  if (iso) return calendar(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  const named = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(value)
  if (named)
    return calendar(
      Number(named[3]),
      'jan feb mar apr may jun jul aug sep oct nov dec'
        .split(' ')
        .indexOf(named[2]!.toLowerCase()) + 1,
      Number(named[1])
    )
  throw new Error('Unable to parse date string')
}
function calendar(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
    throw new Error('Invalid calendar date')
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

export interface DeadlineResolution {
  status: 'explicit' | 'derived' | 'uncertain'
  deadlineDate: Date | null
  formattedDate: string | null
  remainingDays: number | null
  isExpired: boolean
  message: string
}

/**
 * Resolves the statutory deadline for a GST notice without inventing fallback dates.
 * - 'explicit': Stated explicitly on the notice.
 * - 'derived': Stated reply window (e.g. 30 days) from date of service or notice date.
 * - 'uncertain': Missing dates or windows, conflicting data; prompts user to check the notice.
 */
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

export function resolveNoticeDeadline(
  notice: {
    noticeDate?: string | null
    serviceDate?: string | null
    replyDeadlineDate?: string | null
    replyDaysAllowed?: number | null
    isReceiptBased?: boolean
  },
  clock: () => Date = () => new Date()
): DeadlineResolution {
  if (notice.replyDeadlineDate) {
    const explicit = resolveExplicitDeadline(notice.replyDeadlineDate, clock)
    if (explicit) return explicit
  }

  if (notice.isReceiptBased && !notice.serviceDate) {
    return {
      status: 'uncertain',
      deadlineDate: null,
      formattedDate: null,
      remainingDays: null,
      isExpired: false,
      message: 'Check the deadline on your notice',
    }
  }

  const startDateStr = notice.serviceDate || (!notice.isReceiptBased ? notice.noticeDate : null)
  if (startDateStr && notice.replyDaysAllowed && notice.replyDaysAllowed > 0) {
    const derived = resolveDerivedDeadline(startDateStr, notice.replyDaysAllowed, clock)
    if (derived) return derived
  }

  return {
    status: 'uncertain',
    deadlineDate: null,
    formattedDate: null,
    remainingDays: null,
    isExpired: false,
    message: 'Check the deadline on your notice',
  }
}
