/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { proxy } from './proxy'

describe('Security proxy middleware', () => {
  it('attaches required security headers to responses', () => {
    const request = new NextRequest('http://localhost:3000/')
    const response = proxy(request)

    expect(response.headers.get('X-Frame-Options')).toBe('DENY')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(response.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin')
    expect(response.headers.get('Strict-Transport-Security')).toContain('max-age=63072000')
    expect(response.headers.get('Permissions-Policy')).toContain('camera=()')

    const csp = response.headers.get('Content-Security-Policy')
    expect(csp).toBeDefined()
    expect(csp).toContain("frame-ancestors 'none'")
    // Critical security check: unsafe-eval must NEVER be in CSP
    expect(csp).not.toContain("'unsafe-eval'")
  })
})

it.each([
  '/ocr-v1/ocr-controller.js',
  '/ocr-v1/assets/tesseract-worker.min.js',
  '/ocr-v1/assets/pdf.worker.min.mjs',
])('allows Wasm only for the worker response %s', path => {
  const policy = proxy(new NextRequest('http://localhost:3000' + path)).headers.get(
    'Content-Security-Policy'
  )
  expect(policy).toContain("'wasm-unsafe-eval'")
  expect(policy).not.toContain("'unsafe-eval'")
})
it.each(['/', '/trust', '/api/analyze', '/ocr-v1/assets/core/other.js'])(
  'keeps document and API CSP restricted: %s',
  path => {
    const policy = proxy(new NextRequest('http://localhost:3000' + path)).headers.get(
      'Content-Security-Policy'
    )
    expect(policy).not.toContain("'wasm-unsafe-eval'")
    expect(policy).toContain("media-src 'self' blob:")
    expect(policy).toContain("worker-src 'self'")
  }
)
