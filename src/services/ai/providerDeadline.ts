import type { ProviderCallOptions } from './types'

/** Bound the entire response, including body parsing, and propagate cancellation. */
export async function withProviderDeadline<T>(
  operation: (signal: AbortSignal) => PromiseLike<T>,
  options?: ProviderCallOptions
): Promise<T> {
  const controller = new AbortController()
  if (options?.signal?.aborted) throw new Error('Provider request cancelled')
  let timer: ReturnType<typeof setTimeout>
  let onAbort = () => {}
  const cancelled = new Promise<never>((_, reject) => {
    onAbort = () => {
      controller.abort()
      reject(new Error('Provider request cancelled'))
    }
    options?.signal?.addEventListener('abort', onAbort, { once: true })
    const timeoutMs = Math.max(1, Math.min(options?.timeoutMs ?? 6000, 6000))
    timer = setTimeout(() => {
      controller.abort()
      reject(new Error('Provider request timed out'))
    }, timeoutMs)
  })
  try {
    return await Promise.race([operation(controller.signal), cancelled])
  } finally {
    clearTimeout(timer!)
    options?.signal?.removeEventListener('abort', onAbort)
  }
}
