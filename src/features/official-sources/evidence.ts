import { z } from 'zod'

const sourceResult = z.object({
  status: z.enum(['matched', 'unmatched', 'unavailable']),
  fetchedAt: z.iso.datetime().optional(),
  excerpt: z.string().min(1).max(420).optional(),
  daysMentioned: z.union([z.literal(15), z.literal(30)]).optional(),
})

export const snapshotSchema = z.object({
  version: z.literal(1),
  checkedAt: z.iso.datetime().nullable(),
  sources: z.record(z.string(), sourceResult),
})

export type Snapshot = z.infer<typeof snapshotSchema>
export type SourceResult = z.infer<typeof sourceResult>

function date(value: string) {
  return value.slice(0, 16).replace('T', ' ') + ' UTC'
}

export function sourceStatus(source: SourceResult | undefined, now = Date.now()) {
  if (!source) return 'Saved reference · not refreshed'
  if (source.status === 'unavailable') return 'Fetch unavailable · saved reference'
  if (!source.fetchedAt) return 'Saved reference · not refreshed'
  const when = date(source.fetchedAt)
  if (source.status === 'unmatched') return 'No matching passage · fetched ' + when
  const stale = now - Date.parse(source.fetchedAt) > 7 * 24 * 60 * 60 * 1000
  return (stale ? 'Older Olostep snapshot · ' : 'Fetched via Olostep · ') + when
}

export function getComparison(snapshot: Snapshot | null) {
  const a = snapshot?.sources['cbic-web-copy']
  const b = snapshot?.sources['cbic-2019-copy']
  const left = a?.status === 'matched' ? a.daysMentioned : undefined
  const right = b?.status === 'matched' ? b.daysMentioned : undefined
  if (left && right) {
    return left === right
      ? `Both fetched versions mention ${left} days. This does not establish your reply deadline.`
      : `The fetched versions differ: ${left} days on the CBIC webpage and ${right} in the dated compilation.`
  }
  return 'Saved references differ: the CBIC webpage mentions 15 days and the dated compilation mentions 30.'
}
