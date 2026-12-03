/** @jest-environment node */
import { NextRequest } from 'next/server'
import { POST } from './route'

jest.mock('@/services/rateLimit', () => ({
  checkRateLimit: jest.fn(async () => ({
    success: true,
    limit: 10,
    remaining: 9,
    reset: Date.now() + 60000,
  })),
}))

it('times out stalled uploads, cancels the streams, and releases both parser slots', async () => {
  jest.useFakeTimers()
  let cancelled = 0
  const stalled = () => {
    const body = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled++
      },
    })
    return new Request('http://localhost/api/parse-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data; boundary=test' },
      body,
      duplex: 'half',
    } as RequestInit & { duplex: 'half' }) as unknown as NextRequest
  }
  try {
    const one = POST(stalled())
    const two = POST(stalled())
    await jest.advanceTimersByTimeAsync(0)
    expect((await POST(stalled())).status).toBe(429)
    await jest.advanceTimersByTimeAsync(10001)
    expect((await one).status).toBe(408)
    expect((await two).status).toBe(408)
    expect(cancelled).toBe(2)
  } finally {
    jest.useRealTimers()
  }
  const form = new FormData()
  form.append(
    'file',
    new File(['A synthetic text notice to verify parser slots'], 'notice.txt', {
      type: 'text/plain',
    })
  )
  const next = new NextRequest('http://localhost/api/parse-pdf', { method: 'POST', body: form })
  expect((await POST(next)).status).toBe(200)
})
