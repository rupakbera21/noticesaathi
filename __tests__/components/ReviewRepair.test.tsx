import { act, renderHook, waitFor } from '@testing-library/react'
import { useNoticeState } from '@/components/useNoticeState'
import { useScanUpload } from '@/features/scan/useScanUpload'
import { useReview } from '@/features/privacy/useReview'
import { buildMask, NO_CHOICES } from '@/features/privacy/mask'
import { extractNotice } from '@/features/scan/extract'

jest.mock('@/features/scan/extract', () => ({ extractNotice: jest.fn() }))

it('keeps all committed mappings and rejects a competing allocation before React renders', async () => {
  const fetch = global.fetch
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => ({ analysisId: 'mock' }) })
  try {
    const { result } = renderHook(() => useNoticeState(() => {}))
    const source = 'This is a synthetic notice for review.'
    const initial = new Map([['[NAME_1]', 'Original']])
    act(() => result.current.setNoticeText(source))
    act(() =>
      result.current.confirmReview({
        source,
        maskedText: source,
        mapping: initial,
        revealed: new Set(),
        hiddenCount: 1,
      })
    )
    await waitFor(() => expect(result.current.reviewed).toBeDefined())
    const publish = result.current.updateMapping
    act(() => {
      expect(publish(new Map([...initial, ['[NAME_2]', 'New export name']]))).toBe(true)
      expect(publish(initial)).toBe(true)
      expect(publish(new Map([...initial, ['[NAME_2]', 'Competing name']]))).toBe(false)
    })
    expect(result.current.reviewed?.mapping.get('[NAME_2]')).toBe('New export name')
  } finally {
    global.fetch = fetch
  }
})

it('offers provider budget guidance without surfacing arbitrary server text', async () => {
  const fetch = global.fetch
  global.fetch = jest.fn().mockResolvedValue({
    status: 429,
    json: async () => ({ error: 'Untrusted error text' }),
  })
  try {
    const { result } = renderHook(() => useNoticeState(() => {}))
    const source = 'This is a synthetic notice for review.'
    act(() => {
      result.current.setProcessing('providers')
      result.current.setNoticeText(source)
    })
    act(() =>
      result.current.confirmReview({
        source,
        maskedText: source,
        mapping: new Map(),
        revealed: new Set(),
        hiddenCount: 0,
      })
    )
    await waitFor(() => expect(result.current.error).toContain('choose rules-only processing'))
  } finally {
    global.fetch = fetch
  }
})

it('rejects a phrase if even one occurrence overlaps a reserved token and keeps manual masks when showing suggestions', () => {
  const source = 'Legal Name: Sample Business\nHide sample-name and NAME_1; keep [NAME_1]'
  const onChange = jest.fn()
  const choices = { ...NO_CHOICES, phrases: ['sample-name'] }
  const reserved = ['[NAME_1]']
  const { result } = renderHook(() => useReview(source, choices, onChange, reserved))
  expect(result.current.addPhrase('NAME_1')).toBe('missing')
  expect(onChange).not.toHaveBeenCalled()
  result.current.revealAll()
  const shown = buildMask(source, onChange.mock.calls[0]![0], reserved)
  expect(shown.maskedText).toContain('Legal Name: Sample Business')
  expect(shown.maskedText).not.toContain('sample-name')
})

it('permits a manual correction after a failed reread but blocks an initial failure', async () => {
  const mockExtract = jest.mocked(extractNotice)
  const file = new File(['synthetic'], 'notice.png')
  const { result } = renderHook(() =>
    useScanUpload('en', { onStart: jest.fn(), onText: jest.fn() })
  )
  mockExtract.mockRejectedValueOnce(new Error('initial failure'))
  act(() => result.current.start(file))
  await waitFor(() => expect(result.current.error).toBe('engine'))
  expect(result.current.canUseReviewed).toBe(false)
  mockExtract.mockResolvedValueOnce({
    name: file.name,
    kind: 'png',
    pages: [{ number: 1, mode: 'ocr', lines: [{ text: 'A synthetic notice for review' }] }],
  })
  act(() => result.current.start(file))
  await waitFor(() => expect(result.current.canUseReviewed).toBe(true))
  mockExtract.mockRejectedValueOnce(new Error('retry failure'))
  act(() => result.current.reread(undefined, true))
  await waitFor(() => expect(result.current.error).toBe('engine'))
  expect(result.current.canUseReviewed).toBe(false)
  act(() => result.current.correctPage(1, 'A synthetic notice with corrected text'))
  expect(result.current.canUseReviewed).toBe(true)
})
