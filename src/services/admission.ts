import { NextResponse } from 'next/server'
import { checkRateLimit, type PaidBudget } from './rateLimit'

// Outside Vercel do not trust client-supplied forwarding headers.
export function requestClient(req: Request): string {
  const client =
    process.env.VERCEL === '1'
      ? req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
      : null
  return client || 'shared'
}

export async function admit(req: Request, route: string, paid: PaidBudget = false) {
  const result = await checkRateLimit(route + ':' + requestClient(req), paid)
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
export async function readBytes(req: Request, max: number, timeoutMs = 10000) {
  if (Number(req.headers.get('content-length')) > max)
    throw new InputError(413, 'Request too large')
  const reader = req.body?.getReader()
  if (!reader) throw new InputError(400, 'Missing request body')
  const chunks: Uint8Array[] = []
  let size = 0
  let cancellation: InputError | undefined
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  const onAbort = () => {
    cancellation = new InputError(400, 'Request cancelled')
    cancel()
  }
  const timer = setTimeout(() => {
    cancellation = new InputError(408, 'Request body timed out')
    cancel()
  }, timeoutMs)
  if (req.signal.aborted) onAbort()
  else req.signal.addEventListener('abort', onAbort, { once: true })
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (cancellation) throw cancellation
      if (done) break
      size += value.byteLength
      if (size > max) {
        cancel()
        throw new InputError(413, 'Request too large')
      }
      chunks.push(value)
    }
  } catch (error) {
    throw cancellation ?? error
  } finally {
    clearTimeout(timer)
    req.signal.removeEventListener('abort', onAbort)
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
