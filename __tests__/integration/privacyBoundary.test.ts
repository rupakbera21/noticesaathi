/** @jest-environment node */
/* Drives the real routes and orchestrator with only the provider SDKs replaced. */
import { NextRequest } from 'next/server'
import { buildMask } from '@/features/privacy/mask'
import { maskNotes } from '@/features/privacy/restore'
import { GeminiProvider } from '@/services/ai/geminiProvider'
import { GroqProvider } from '@/services/ai/groqProvider'
import { ReplyDrafter } from '@/services/ai/replyDrafter'

const mockSent: string[] = []
const mockMode = { gemini: 'ok', groq: 'ok' }
const mockExtraction = JSON.stringify({
  noticeType: 'ASMT_10_SCRUTINY',
  noticeTypeDescription: 'Scrutiny',
  taxpayerGstin: '[GSTIN_1]',
  taxpayerTradeName: '[NAME_1]',
  totalStatedDemand: 45500,
})

function mockAnswer(provider: 'gemini' | 'groq', request: unknown) {
  mockSent.push(JSON.stringify(request))
  const text = JSON.stringify(request)
  // Providers sometimes echo their input in errors.
  if (mockMode[provider] === 'fail') throw new Error(`provider rejected ${text}`)
  if (mockMode[provider] === 'garbage') return text
  return text.includes('Analyze this Indian GST Notice') ? mockExtraction : 'Explanation [NAME_1]'
}

jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel(config: unknown) {
      return {
        generateContent: async (prompt: string) => {
          const text = mockAnswer('gemini', [config, prompt])
          return { response: { text: () => text } }
        },
      }
    }
  },
}))
jest.mock('groq-sdk/shims/node', () => ({}))
jest.mock('groq-sdk', () => ({
  __esModule: true,
  default: class {
    chat = {
      completions: {
        create: async (request: unknown) => ({
          choices: [{ message: { content: mockAnswer('groq', request) } }],
        }),
      },
    }
  },
}))

const SECRETS = [
  '19ZZZZZ9999Z1Z9',
  'ZZZZZ9999Z',
  'QQQQQ1111Q',
  'Quokka Synthetic Traders',
  'zed.quokka@example.test',
  '98765 43210',
  '7 Imaginary Lane',
  'ZZ/2024/000777',
  '000011112222',
  'Nila Placeholderson',
]
const NOTICE = `FORM GST ASMT-10
Reference No: ZZ/2024/000777
GSTIN: 19ZZZZZ9999Z1Z9
PAN: QQQQQ1111Q
Legal Name: M/s Quokka Synthetic Traders
Address: 7 Imaginary Lane, Nowhere 700001
Email: zed.quokka@example.test
Mobile: +91 98765 43210
Bank Account No: 000011112222
Attention Nila Placeholderson
Tax: Rs 42,000
Interest under Sec 50: Rs 3,500
Total Stated Demand: Rs 45,500
Reply within 30 days of receipt of this notice.`

const session = buildMask(NOTICE, { revealed: new Set(), phrases: ['Nila Placeholderson'] })
const notes = maskNotes(
  'Quokka Synthetic Traders paid; ask zed.quokka@example.test or 98765 43210. PAN QQQQQ1111Q',
  session.mapping,
  new Set(),
  session.maskedText
).text

function leaks(text: string) {
  return SECRETS.filter(secret => text.toLowerCase().includes(secret.toLowerCase()))
}

const post = (path: string, body: unknown) =>
  new NextRequest(`http://localhost${path}`, { method: 'POST', body: JSON.stringify(body) })

const logged: unknown[] = []
const spies = (['log', 'info', 'warn', 'error', 'debug', 'trace'] as const).map(method =>
  jest.spyOn(console, method).mockImplementation((...args) => void logged.push(args))
)
const writes: string[] = []
for (const stream of [process.stdout, process.stderr]) {
  const original = stream.write.bind(stream)
  jest.spyOn(stream, 'write').mockImplementation((chunk, ...rest) => {
    writes.push(String(chunk))
    return original(chunk, ...(rest as []))
  })
}
afterAll(() => spies.forEach(spy => spy.mockRestore()))

async function analyze(gemini: string, groq: string, language = 'en') {
  Object.assign(mockMode, { gemini, groq })
  process.env['GEMINI_API_KEY'] = 'test-key'
  process.env['GROQ_API_KEY'] = 'test-key'
  let response!: Response
  await jest.isolateModulesAsync(async () => {
    const { POST } = await import('@/app/api/analyze/route')
    response = await POST(post('/api/analyze', { noticeText: session.maskedText, language }))
  })
  return { status: response.status, body: await response.text() }
}

beforeEach(() => {
  mockSent.length = 0
})

describe('outbound payloads', () => {
  it('starts from a notice and notes with every synthetic identifier removed', () => {
    expect(leaks(NOTICE)).toHaveLength(SECRETS.length)
    expect(leaks(session.maskedText)).toEqual([])
    expect(leaks(notes)).toEqual([])
  })

  it.each([
    ['Gemini succeeds', 'ok', 'ok', 'GEMINI', 2],
    ['Gemini fails and Groq succeeds', 'fail', 'ok', 'GROQ', 4],
    ['both fail and rules take over', 'fail', 'fail', 'RULE_BASED_FALLBACK', 4],
    ['both return unusable output', 'garbage', 'fail', 'RULE_BASED_FALLBACK', 4],
  ])('%s without sending a hidden value', async (_label, gemini, groq, provider, minimum) => {
    for (const language of ['en', 'hi', 'bn']) {
      mockSent.length = 0
      const { status, body } = await analyze(gemini, groq, language)
      expect(status).toBe(200)
      expect(JSON.parse(body).orchestration.providerUsed).toBe(provider)
      expect(mockSent.length).toBeGreaterThanOrEqual(provider === 'GEMINI' ? 2 : minimum - 1)
      expect(leaks(mockSent.join('\n'))).toEqual([])
      expect(leaks(body)).toEqual([])
    }
  })

  it('keeps identity fields and amounts usable in the rule-based path', async () => {
    const { body } = await analyze('fail', 'fail')
    const { notice, totals } = JSON.parse(body)
    expect(notice.taxpayerGstin).toBe('[GSTIN_1]')
    expect(notice.totalStatedDemand).toBe(45500)
    expect(totals.isConsistent).toBe(true)
  })

  it.each(['ok', 'fail'])('keeps draft-reply provider calls masked (%s)', async mode => {
    Object.assign(mockMode, { gemini: mode, groq: mode })
    const { body } = await analyze(mode, mode)
    mockSent.length = 0
    const notice = JSON.parse(body).notice
    for (const provider of [new GeminiProvider('k'), new GroqProvider('k')]) {
      const draft = await new ReplyDrafter(provider).generateReply(notice, 'citations', notes)
      expect(leaks(JSON.stringify(draft))).toEqual([])
    }
    expect(mockSent).toHaveLength(2)
    expect(leaks(mockSent.join('\n'))).toEqual([])
    const { POST } = await import('@/app/api/draft-reply/route')
    const response = await POST(post('/api/draft-reply', { notice, userNotes: notes }))
    expect(response.status).toBe(200)
    expect(leaks(await response.text())).toEqual([])
  })

  it('returns safe errors that do not repeat input', async () => {
    const { POST: draft } = await import('@/app/api/draft-reply/route')
    const bad = new NextRequest('http://localhost/api/draft-reply', {
      method: 'POST',
      body: SECRETS[3],
    })
    const broken = await draft(bad)
    expect(broken.status).toBe(500)
    expect(leaks(await broken.text())).toEqual([])
    const big = await draft(post('/api/draft-reply', { pad: 'x'.repeat(100_001) }))
    expect(big.status).toBe(413)
    const { POST } = await import('@/app/api/analyze/route')
    const unparsable = await POST(
      new NextRequest('http://localhost/api/analyze', { method: 'POST', body: SECRETS[0] })
    )
    expect(unparsable.status).toBe(500)
    expect(await unparsable.json()).toEqual({ error: 'Failed to analyze notice' })
  })

  it('logged none of the synthetic identifiers on any path above', () => {
    expect(leaks(JSON.stringify(logged) + writes.join(''))).toEqual([])
  })
})
