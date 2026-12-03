import { NextResponse } from 'next/server'
import { checkRateLimit } from './rateLimit'

export async function admit(req: Request, route: string, paid = false) {
  // Outside Vercel do not trust client-supplied forwarding headers.
  const client =
    process.env.VERCEL === '1'
      ? req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
      : null
  const result = await checkRateLimit(route + ':' + (client || 'shared'), paid)
  if (!result.success)
    return NextResponse.json(
      { error: 'Request budget unavailable. Retry later or choose rules-only processing.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))),
        },
      }
    )
  return null
}
export class InputError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}
export async function readBytes(req: Request, max: number) {
  if (Number(req.headers.get('content-length')) > max)
    throw new InputError(413, 'Request too large')
  const reader = req.body?.getReader()
  if (!reader) throw new InputError(400, 'Missing request body')
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > max) {
        await reader.cancel()
        throw new InputError(413, 'Request too large')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return Buffer.concat(chunks)
}
export async function readJson(req: Request) {
  const bytes = await readBytes(req, 128000)
  try {
    return JSON.parse(bytes.toString('utf8')) as unknown
  } catch {
    throw new InputError(400, 'Invalid JSON')
  }
}
export function safeError(e: unknown) {
  return NextResponse.json(
    { error: e instanceof InputError ? e.message : 'Processing failed' },
    { status: e instanceof InputError ? e.status : 500 }
  )
}
