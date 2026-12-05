import { checkRateLimit } from './rateLimit'

// Mock Upstash
jest.mock('@upstash/redis', () => ({
  Redis: jest.fn().mockImplementation(() => ({
    get: jest.fn(),
    set: jest.fn(),
    ping: jest.fn().mockResolvedValue('PONG'),
  })),
}))

jest.mock('@upstash/ratelimit', () => ({
  Ratelimit: Object.assign(
    jest.fn().mockImplementation(() => ({
      limit: jest.fn().mockResolvedValue({
        success: true,
        limit: 10,
        remaining: 9,
        reset: Date.now() + 60000,
      }),
    })),
    {
      slidingWindow: jest.fn(),
    }
  ),
}))

describe('Rate Limiter Service', () => {
  it('returns successful check when Upstash is configured or falls open gracefully', async () => {
    const res = await checkRateLimit('test-client-ip-127-0-0-1')
    expect(res.success).toBe(true)
    expect(res.limit).toBeGreaterThan(0)
    expect(res.remaining).toBeDefined()
  })

  it('handles multiple requests without throwing errors', async () => {
    const promises = Array.from({ length: 3 }, () => checkRateLimit('bulk-client-ip'))
    const results = await Promise.all(promises)
    results.forEach(r => {
      expect(typeof r.success).toBe('boolean')
    })
  })
})

it('refuses paid work when distributed quota throws or times out', async () => {
  const oldUrl = process.env.UPSTASH_REDIS_REST_URL,
    oldToken = process.env.UPSTASH_REDIS_REST_TOKEN
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid'
  process.env.UPSTASH_REDIS_REST_TOKEN = 'synthetic'
  try {
    await jest.isolateModulesAsync(async () => {
      const { Ratelimit } = await import('@upstash/ratelimit')
      const limit = jest
        .fn()
        .mockRejectedValueOnce(Error('offline'))
        .mockResolvedValue({ success: true, reason: 'timeout', reset: Date.now() + 60000 })
      ;(Ratelimit as unknown as jest.Mock).mockImplementation(() => ({ limit }))
      const { checkRateLimit: check } = await import('./rateLimit')
      expect((await check('test', true)).success).toBe(false)
      expect((await check('test', true)).success).toBe(false)
      expect((await check('tts-provider:client', 'tts')).success).toBe(false)

      limit.mockImplementation(async (key: string) => ({
        success: key !== 'tts-global',
        reset: Date.now() + 60000,
      }))
      expect((await check('tts-provider:client', 'tts')).success).toBe(false)
      expect((await check('provider:client', true)).success).toBe(true)
      expect(limit.mock.calls.slice(-4)).toEqual([
        ['tts-provider:client'],
        ['tts-global'],
        ['provider:client'],
        ['provider-global'],
      ])
    })
  } finally {
    if (oldUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL
    else process.env.UPSTASH_REDIS_REST_URL = oldUrl
    if (oldToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN
    else process.env.UPSTASH_REDIS_REST_TOKEN = oldToken
  }
})

describe('Official source budgets', () => {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN

  afterEach(() => {
    if (redisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL
    else process.env.UPSTASH_REDIS_REST_URL = redisUrl
    if (redisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN
    else process.env.UPSTASH_REDIS_REST_TOKEN = redisToken
  })

  it.each(['missing', 'throwing'])('isolates source admission with %s Redis', async mode => {
    if (mode === 'missing') {
      delete process.env.UPSTASH_REDIS_REST_URL
      delete process.env.UPSTASH_REDIS_REST_TOKEN
    } else {
      process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid'
      process.env.UPSTASH_REDIS_REST_TOKEN = 'synthetic'
    }

    await jest.isolateModulesAsync(async () => {
      const { Ratelimit } = await import('@upstash/ratelimit')
      ;(Ratelimit as unknown as jest.Mock).mockImplementation(() => ({
        limit: jest.fn().mockRejectedValue(new Error('offline')),
      }))
      const { checkRateLimit: check, takeOfficialSourceBudget } = await import('./rateLimit')
      for (let i = 0; i < 60; i += 1) {
        expect((await check('sources-verify:shared')).success).toBe(true)
      }
      expect((await check('sources-verify:another-client')).success).toBe(false)
      expect((await check('analyze:shared')).remaining).toBe(59)
      expect(await takeOfficialSourceBudget()).toBe(false)
    })
  })

  it('uses separate Redis keys and refuses denied or unconfirmed quota', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'synthetic'

    await jest.isolateModulesAsync(async () => {
      const { Ratelimit } = await import('@upstash/ratelimit')
      const limit = jest
        .fn()
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ success: false })
        .mockResolvedValueOnce({ success: true, reason: 'timeout' })
      ;(Ratelimit as unknown as jest.Mock).mockImplementation(() => ({ limit }))
      const { takeOfficialSourceBudget } = await import('./rateLimit')
      expect(await takeOfficialSourceBudget()).toBe(true)
      expect(await takeOfficialSourceBudget()).toBe(false)
      expect(await takeOfficialSourceBudget()).toBe(false)
      expect(limit.mock.calls).toEqual(Array.from({ length: 3 }, () => ['olostep-public-global']))
    })
  })
  it('keeps completed analysis quota separate and limits each analysis', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.invalid'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'synthetic'
    await jest.isolateModulesAsync(async () => {
      const { Ratelimit } = await import('@upstash/ratelimit')
      const counts = new Map<string, number>()
      const limit = jest.fn(async (key: string) => {
        const count = (counts.get(key) ?? 0) + 1
        counts.set(key, count)
        return { success: count <= (key === 'olostep-analysis-global' ? 7 : 3) }
      })
      ;(Ratelimit as unknown as jest.Mock).mockImplementation(() => ({ limit }))
      const { takeOfficialSourceBudget } = await import('./rateLimit')
      expect(
        await Promise.all(Array.from({ length: 4 }, () => takeOfficialSourceBudget()))
      ).toEqual([true, true, true, false])
      expect(
        await Promise.all(Array.from({ length: 4 }, () => takeOfficialSourceBudget('analysis-1')))
      ).toEqual([true, true, true, false])
      expect(counts.get('olostep-analysis-global')).toBe(3)
    })
  })
})
