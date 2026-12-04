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
    return offline(paid)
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
    return offline(paid)
  }
}

let windowEnd = 0,
  used = 0
function offline(paid: PaidBudget): RateLimitResult {
  if (Date.now() >= windowEnd) {
    windowEnd = Date.now() + 60000
    used = 0
  }
  return {
    success: !paid && ++used <= 60,
    limit: 60,
    remaining: Math.max(0, 60 - used),
    reset: windowEnd,
  }
}
