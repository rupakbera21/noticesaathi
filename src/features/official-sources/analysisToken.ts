import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const TOKEN_LIFETIME_MS = 10 * 60_000

function digestIdentifiers(identifiers: string[]): string {
  return createHash('sha256').update(JSON.stringify(identifiers)).digest('hex')
}

function signature(
  analysisId: string,
  digest: string,
  expiry: string,
  client: string
): string | null {
  const secret = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!secret || !process.env.UPSTASH_REDIS_REST_URL) return null
  const key = createHmac('sha256', secret).update('noticesaathi:source-check:v2').digest()
  return createHmac('sha256', key)
    .update(JSON.stringify([analysisId, digest, expiry, client]))
    .digest('hex')
}

export function createSourceCheckToken(
  analysisId: string,
  identifiers: string[],
  client = 'shared'
): string | undefined {
  const expiry = String(Date.now() + TOKEN_LIFETIME_MS)
  const digest = digestIdentifiers(identifiers)
  const mac = signature(analysisId, digest, expiry, client)
  return mac ? `${expiry}.${analysisId}.${digest}.${mac}` : undefined
}

export function readSourceCheckProof(token: string | undefined, client = 'shared') {
  if (!token || token.length > 260) return null
  const match = token.match(/^(\d{13})\.([a-zA-Z0-9-]{1,120})\.([a-f0-9]{64})\.([a-f0-9]{64})$/)
  if (!match) return null
  const expiry = match[1]!
  const analysisId = match[2]!
  const digest = match[3]!
  const mac = match[4]!
  const deadline = Number(expiry)
  if (deadline <= Date.now() || deadline > Date.now() + TOKEN_LIFETIME_MS) return null
  const expected = signature(analysisId, digest, expiry, client)
  if (!expected || !timingSafeEqual(Buffer.from(mac, 'hex'), Buffer.from(expected, 'hex')))
    return null
  return { analysisId, digest }
}

export function isValidSourceCheckToken(
  token: string | undefined,
  analysisId: string,
  identifiers: string[],
  client = 'shared'
): boolean {
  const proof = readSourceCheckProof(token, client)
  return Boolean(
    proof && proof.analysisId === analysisId && proof.digest === digestIdentifiers(identifiers)
  )
}
