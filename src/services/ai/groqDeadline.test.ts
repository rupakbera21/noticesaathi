/** @jest-environment node */
import 'groq-sdk/shims/node'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import Groq from 'groq-sdk'
import { GroqProvider } from './groqProvider'
import { ExtractedNoticeSchema } from '@/schemas/notice'

const notice = ExtractedNoticeSchema.parse({
  noticeType: 'OTHER_GST_NOTICE',
  noticeTypeDescription: 'Synthetic notice',
})
let server: Server
let baseURL: string
let closed: Promise<void>

beforeEach(async () => {
  closed = new Promise<void>(resolve => {
    server = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.write('{"choices":')
      res.on('close', resolve)
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  server.closeAllConnections()
  await new Promise<void>(resolve => server.close(() => resolve()))
})

it.each(['extract', 'explain', 'draft'] as const)(
  'aborts a stalled %s response body',
  async mode => {
    const provider = new GroqProvider('synthetic-key')
    ;(provider as unknown as { client: Groq }).client = new Groq({
      apiKey: 'synthetic-key',
      baseURL,
      maxRetries: 0,
      timeout: 6000,
    })
    const options = { timeoutMs: 150 }
    const result =
      mode === 'extract'
        ? provider.extractNotice('Synthetic notice', options)
        : mode === 'explain'
          ? provider.generateExplanation(notice, '', 'en', options)
          : provider.draftReply(notice, '', undefined, options)
    await expect(result).rejects.toThrow('Provider request timed out')
    await closed
  }
)
