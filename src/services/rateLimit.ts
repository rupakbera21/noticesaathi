import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

let ratelimitInstance: Ratelimit | null = null

function getRatelimit(): Ratelimit | null {
  if (ratelimitInstance) return ratelimitInstance

  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN

  if (!url || !token) return null

  try {
    const redis = new Redis({ url, token })
    ratelimitInstance = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, '60 s'),
      analytics: false,
      timeout: 1500,
      prefix: 'noticesaathi:ratelimit',
    })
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

// Charge one shared budget slot per actual Olostep attempt across all instances.
export async function takeOfficialSourceBudget(): Promise<boolean> {
  const limiter = getRatelimit()
  if (!limiter) return false

  try {
    const result = await limiter.limit('olostep-global')
    return result.success && result.reason !== 'timeout'
  } catch {
    return false
  }
}

const sharedWindow = { end: 0, used: 0 }
const sourceVerificationWindow = { end: 0, used: 0 }

function offline(identifier: string, paid: PaidBudget): RateLimitResult {
  const window = identifier.startsWith('sources-verify:') ? sourceVerificationWindow : sharedWindow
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
