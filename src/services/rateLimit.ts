import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { createHash, randomUUID } from 'node:crypto'

const ratelimitInstances = new Map<number, Ratelimit>()

function getRatelimit(limit = 10): Ratelimit | null {
  const existing = ratelimitInstances.get(limit)
  if (existing) return existing

  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN

  if (!url || !token) return null

  try {
    const redis = new Redis({ url, token })
    const ratelimitInstance = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, '60 s'),
      analytics: false,
      timeout: 1500,
      prefix: 'noticesaathi:ratelimit',
    })
    ratelimitInstances.set(limit, ratelimitInstance)
    return ratelimitInstance
  } catch {
    return null
  }
}

export interface RateLimitResult {
  success: boolean
  limit: number
  remaining: number
  reset: number
}

/**
 * Checks route/client budgets and the applicable distributed paid-work budget.
 * Without Redis, only bounded rules-only work is allowed.
 */
export type PaidBudget = boolean | 'tts'

export async function checkRateLimit(
  identifier: string,
  paid: PaidBudget = false
): Promise<RateLimitResult> {
  const limiter = getRatelimit()
  if (!limiter) {
    return offline(identifier, paid)
  }

  try {
    const res = await limiter.limit(identifier)
    const budget =
      paid && res.success && res.reason !== 'timeout'
        ? await limiter.limit(paid === 'tts' ? 'tts-global' : 'provider-global')
        : res
    return {
      success:
        res.reason !== 'timeout' && budget.reason !== 'timeout' && res.success && budget.success,
      limit: res.limit,
      remaining: res.remaining,
      reset: res.reset,
    }
  } catch {
    // No distributed quota means no provider call.
    return offline(identifier, paid)
  }
}

// Atomically check all analysis limits before debiting any of them.
export const ANALYSIS_BUDGET_SCRIPT = `
if redis.call('EXISTS', KEYS[4]) == 1 then return 0 end
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local caps = {7, 3, 3}
for i = 1, 3 do
  redis.call('ZREMRANGEBYSCORE', KEYS[i], '-inf', now - 60000)
  if redis.call('ZCARD', KEYS[i]) >= caps[i] then return 0 end
end
for i = 1, 3 do
  redis.call('ZADD', KEYS[i], now, ARGV[1])
  redis.call('PEXPIRE', KEYS[i], 60000)
end
return 1
`

// The marker prevents a delayed debit from racing with cancellation.
export const CANCEL_ANALYSIS_BUDGET_SCRIPT = `
redis.call('SET', KEYS[4], '1', 'PX', 120000)
for i = 1, 3 do
  redis.call('ZREM', KEYS[i], ARGV[1])
end
return 1
`

export async function takeOfficialSourceBudget(
  verifiedAnalysisId?: string,
  verifiedClient?: string
): Promise<boolean> {
  try {
    if (!verifiedAnalysisId) {
      const publicLimiter = getRatelimit(3)
      if (!publicLimiter) return false
      const result = await publicLimiter.limit('olostep-public-global')
      return result.success && result.reason !== 'timeout'
    }
    const url = process.env.UPSTASH_REDIS_REST_URL
    const token = process.env.UPSTASH_REDIS_REST_TOKEN
    if (!url || !token || !verifiedClient) return false
    const clientHash = createHash('sha256').update(verifiedClient).digest('hex')
    const redis = new Redis({ url, token, retry: false, signal: () => AbortSignal.timeout(1500) })
    const attemptId = randomUUID()
    const keys = [
      '{noticesaathi:olostep:analysis}:global',
      `{noticesaathi:olostep:analysis}:client:${clientHash}`,
      `{noticesaathi:olostep:analysis}:id:${verifiedAnalysisId}`,
      `{noticesaathi:olostep:analysis}:cancel:${attemptId}`,
    ]
    try {
      return (await redis.eval(ANALYSIS_BUDGET_SCRIPT, keys, [attemptId])) === 1
    } catch {
      // No scrape can start without confirmation. Undo a possible late debit.
      try {
        await redis.eval(CANCEL_ANALYSIS_BUDGET_SCRIPT, keys, [attemptId])
      } catch {
        // Redis is unreachable; any unconfirmed debit expires with the window.
      }
      return false
    }
  } catch {
    return false
  }
}

const sharedWindow = { end: 0, used: 0 }
const sourceVerificationWindow = { end: 0, used: 0 }
const sourceAnalysisWindow = { end: 0, used: 0 }

function offline(identifier: string, paid: PaidBudget): RateLimitResult {
  const window = identifier.startsWith('sources-verify-analysis:')
    ? sourceAnalysisWindow
    : identifier.startsWith('sources-verify:')
      ? sourceVerificationWindow
      : sharedWindow
  const now = Date.now()
  if (now >= window.end) {
    window.end = now + 60000
    window.used = 0
  }
  return {
    success: !paid && ++window.used <= 60,
    limit: 60,
    remaining: Math.max(0, 60 - window.used),
    reset: window.end,
  }
}
