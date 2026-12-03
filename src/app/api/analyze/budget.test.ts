/** @jest-environment node */
import { NextRequest } from 'next/server'
import { checkRateLimit } from '@/services/rateLimit'
import { GroqProvider } from '@/services/ai/groqProvider'
jest.mock('@/services/rateLimit', () => ({ checkRateLimit: jest.fn() }))
it('denial and rules-only make no outbound calls; a timed-out primary falls back once', async () => {
  const oldGemini = process.env.GEMINI_API_KEY,
    oldGroq = process.env.GROQ_API_KEY
  const originalFetch = global.fetch
  process.env.GEMINI_API_KEY = 'synthetic-test-key'
  process.env.GROQ_API_KEY = 'synthetic-test-key'
  const quota = jest.mocked(checkRateLimit)
  const result = { limit: 10, remaining: 0, reset: Date.now() + 60000 }
  quota.mockResolvedValue({ ...result, success: false })
  const fallback = jest
    .spyOn(GroqProvider.prototype, 'extractNotice')
    .mockRejectedValue(Error('mock unavailable'))
  let started!: () => void
  const entered = new Promise<void>(r => {
    started = r
  })
  const outbound = jest.fn(
    (_url: unknown, options: { signal: AbortSignal }) =>
      new Promise<Response>((_r, reject) => {
        started()
        options.signal.addEventListener('abort', () => reject(Error('mock timeout')), {
          once: true,
        })
      })
  )
  global.fetch = outbound as unknown as typeof fetch
  try {
    const { POST } = await import('./route')
    const request = (processing: string) =>
      new NextRequest('http://localhost/api/analyze', {
        method: 'POST',
        body: JSON.stringify({
          processing,
          noticeText: 'Synthetic letter with no established demand.',
        }),
      })
    const denied = await POST(request('providers'))
    expect(denied.status).toBe(429)
    expect(denied.headers.has('Retry-After')).toBe(true)
    quota.mockResolvedValue({ ...result, success: true })
    expect((await POST(request('rules'))).status).toBe(200)
    expect(outbound).not.toHaveBeenCalled()
    expect(fallback).not.toHaveBeenCalled()
    jest.useFakeTimers()
    const response = POST(request('providers'))
    await entered
    await jest.advanceTimersByTimeAsync(6001)
    const data = await (await response).json()
    expect(outbound).toHaveBeenCalledTimes(1)
    expect(fallback).toHaveBeenCalledTimes(1)
    expect(data.orchestration.providerUsed).toBe('RULE_BASED_FALLBACK')
  } finally {
    jest.useRealTimers()
    global.fetch = originalFetch
    fallback.mockRestore()
    if (oldGemini === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = oldGemini
    if (oldGroq === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = oldGroq
  }
})
