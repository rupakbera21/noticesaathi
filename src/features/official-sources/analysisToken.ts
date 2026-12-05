import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

// A short-lived capability binds reserved capacity to the completed analysis and
// exactly the public identifiers returned by that analysis.
const TOKEN_LIFETIME_MS = 10 * 60_000

function signature(analysisId: string, identifiers: string[], expiry: string): string | null {
  const secret = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!secret || !process.env.UPSTASH_REDIS_REST_URL) return null
  const key = createHmac('sha256', secret).update('noticesaathi:source-check:v1').digest()
  const digest = createHash('sha256').update(JSON.stringify(identifiers)).digest('hex')
  return createHmac('sha256', key)
    .update(JSON.stringify([analysisId, digest, expiry]))
    .digest('hex')
}

export function createSourceCheckToken(
  analysisId: string,
  identifiers: string[]
): string | undefined {
  const expiry = String(Date.now() + TOKEN_LIFETIME_MS)
  const mac = signature(analysisId, identifiers, expiry)
  return mac ? `${expiry}.${mac}` : undefined
}

export function isValidSourceCheckToken(
  token: string | undefined,
  analysisId: string,
  identifiers: string[]
): boolean {
  if (!token) return false
  const [expiry, mac, extra] = token.split('.')
  if (!expiry || !mac || extra || !/^\d{13}$/.test(expiry) || !/^[a-f0-9]{64}$/.test(mac))
    return false
  const deadline = Number(expiry)
  if (deadline <= Date.now() || deadline > Date.now() + TOKEN_LIFETIME_MS) return false
  const expected = signature(analysisId, identifiers, expiry)
  return Boolean(expected && timingSafeEqual(Buffer.from(mac, 'hex'), Buffer.from(expected, 'hex')))
}
