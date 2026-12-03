import { NextRequest, NextResponse } from 'next/server'
import { Worker } from 'node:worker_threads'
import path from 'node:path'
import { admit, readBytes, safeError, InputError } from '@/services/admission'
export const runtime = 'nodejs'
const fileLimit = 4 * 1024 * 1024
let active = 0
type Parsed = { text: string; numPages: number }
function parsePdf(bytes: Buffer): Promise<Parsed> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(process.cwd(), 'scripts/parse-pdf-worker.mjs'), {
      workerData: { bytes },
      resourceLimits: { maxOldGenerationSizeMb: 96 },
    })
    const timer = setTimeout(() => {
      void worker.terminate()
      reject(new InputError(422, 'PDF took too long to process'))
    }, 8000)
    worker.once('message', (msg: Parsed | { error: string; status: number }) => {
      clearTimeout(timer)
      void worker.terminate()
      if ('error' in msg) reject(new InputError(msg.status, msg.error))
      else resolve(msg)
    })
    worker.once('error', () => {
      clearTimeout(timer)
      reject(new InputError(422, 'Cannot process PDF'))
    })
    worker.once('exit', () => {
      clearTimeout(timer)
      reject(new InputError(422, 'PDF processing stopped'))
    })
  })
}
async function extract(file: File) {
  if (file.size > fileLimit) throw new InputError(413, 'File exceeds maximum size of 4 MiB')
  const bytes = Buffer.from(await file.arrayBuffer())
  if (
    /\.pdf$/i.test(file.name) &&
    ['application/pdf', 'application/octet-stream', ''].includes(file.type) &&
    bytes.subarray(0, 5).toString() === '%PDF-'
  )
    return parsePdf(bytes)
  if (
    !/\.txt$/i.test(file.name) ||
    !['text/plain', 'application/octet-stream', ''].includes(file.type) ||
    bytes.includes(0)
  )
    throw new InputError(415, 'Expected a PDF or UTF-8 text file')
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim(), numPages: 1 }
  } catch {
    throw new InputError(415, 'Invalid UTF-8 text')
  }
}
export async function POST(req: NextRequest) {
  const denied = await admit(req, 'parse-pdf')
  if (denied) return denied
  if (active >= 2)
    return NextResponse.json(
      { error: 'Parser busy' },
      { status: 429, headers: { 'Retry-After': '5' } }
    )
  active++
  try {
    const bytes = await readBytes(req, fileLimit + 65536)
    let form: FormData
    try {
      form = await new Response(new Uint8Array(bytes), { headers: req.headers }).formData()
    } catch {
      throw new InputError(400, 'Invalid multipart data')
    }
    const file = form.get('file')
    if (!file || typeof file === 'string') throw new InputError(400, 'No file provided')
    const result = await extract(file)
    if (result.text.length > 25000) throw new InputError(413, 'Text exceeds 25,000 characters')
    if (result.text.length < 20) throw new InputError(422, 'Insufficient readable text')
    return NextResponse.json({
      success: true,
      ...result,
      filename: file.name,
      charCount: result.text.length,
    })
  } catch (e) {
    return safeError(e)
  } finally {
    active--
  }
}
