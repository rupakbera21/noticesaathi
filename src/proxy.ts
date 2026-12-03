import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

/**
 * Security headers middleware.
 *
 * Trade-offs documented here (never 'unsafe-eval' in production):
 * - `style-src 'unsafe-inline'`: required by Next.js for critical CSS injection.
 *   Production never uses 'unsafe-eval'. Tested in CI.
 * - `script-src 'nonce-...'` nonce approach is deferred to Phase 4 when CSP is tightened.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'", // Next.js inline scripts; no eval
  "style-src 'self' 'unsafe-inline'", // Next.js critical CSS
  "img-src 'self' data: blob:",
  "worker-src 'self'",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self'", // expanded per-provider in Phase 3
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

export function proxy(request: NextRequest): NextResponse {
  const response = NextResponse.next()

  const isOcrWorker = [
    '/ocr-v1/ocr-controller.js',
    '/ocr-v1/assets/tesseract-worker.min.js',
    '/ocr-v1/assets/pdf.worker.min.mjs',
  ].includes(request.nextUrl.pathname)
  // Permit WebAssembly in these same-origin workers only, never in document script policy.
  const policy = isOcrWorker
    ? CSP.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'wasm-unsafe-eval'")
    : CSP
  response.headers.set('Content-Security-Policy', policy)
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|public/).*)'],
}
