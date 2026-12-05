/** @jest-environment node */
import { createSourceCheckToken, isValidSourceCheckToken } from './analysisToken'

describe('completed analysis source check capability', () => {
  const env = { ...process.env }
  beforeEach(() => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'synthetic'
    jest.useFakeTimers()
    jest.setSystemTime(new Date('2026-12-05T00:00:00Z'))
  })
  afterEach(() => {
    process.env = { ...env }
    jest.useRealTimers()
  })

  it('binds the token to the analysis and citations, and rejects tampering or expiry', () => {
    const token = createSourceCheckToken('analysis-1', ['Section 62', 'Rule 68'])
    expect(isValidSourceCheckToken(token, 'analysis-1', ['Section 62', 'Rule 68'])).toBe(true)
    expect(
      isValidSourceCheckToken(token, 'analysis-1', ['Section 62', 'Rule 68'], 'other-client')
    ).toBe(false)
    expect(isValidSourceCheckToken(token, 'analysis-2', ['Section 62', 'Rule 68'])).toBe(false)
    expect(isValidSourceCheckToken(token, 'analysis-1', ['Section 62'])).toBe(false)
    expect(isValidSourceCheckToken(`${token}0`, 'analysis-1', ['Section 62', 'Rule 68'])).toBe(
      false
    )
    jest.advanceTimersByTime(600_000)
    expect(isValidSourceCheckToken(token, 'analysis-1', ['Section 62', 'Rule 68'])).toBe(false)
  })

  it('does not create a capability without distributed quota credentials', () => {
    delete process.env.UPSTASH_REDIS_REST_URL
    expect(createSourceCheckToken('analysis-1', ['Section 62'])).toBeUndefined()
  })
})
