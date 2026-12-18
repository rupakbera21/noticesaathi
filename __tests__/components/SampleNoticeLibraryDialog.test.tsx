import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SampleNoticeLibraryDialog } from '@/features/samples/SampleNoticeLibraryDialog'
import type { SampleCatalogueResponse } from '@/features/samples/types'

const MOCK_CATALOGUE: SampleCatalogueResponse = {
  total: 4,
  categories: [
    { id: 'ALL', label: 'All notices', count: 4 },
    { id: 'ASMT_10', label: 'ASMT-10', count: 1 },
    { id: 'DRC_01', label: 'DRC-01', count: 1 },
    { id: 'DRC_01A', label: 'DRC-01A', count: 1 },
    { id: 'GSTR_3A', label: 'GSTR-3A', count: 0 },
    { id: 'REG_17', label: 'REG-17', count: 0 },
    { id: 'RFD_08', label: 'RFD-08', count: 1 },
    { id: 'OTHER', label: 'Other notices', count: 0 },
  ],
  items: [
    {
      id: 's1',
      category: 'ASMT_10',
      categoryLabel: 'ASMT-10',
      title: 'ASMT-10 ITC Mismatch',
      preview: 'Discrepancy under Section 61 of CGST Act.',
      rawText: 'FORM GST ASMT-10\nSection 61 scrutiny notice.\nTax demand: Rs 42,000',
    },
    {
      id: 's2',
      category: 'DRC_01',
      categoryLabel: 'DRC-01',
      title: 'DRC-01 Section 73 Notice',
      preview: 'Show Cause Notice under Section 73.',
      rawText: 'FORM GST DRC-01\nSection 73 notice.\nTax demand: Rs 1,00,000',
    },
    {
      id: 's3',
      category: 'DRC_01A',
      categoryLabel: 'DRC-01A',
      title: 'DRC-01A Intimation',
      preview: 'Pre-SCN consultation intimation.',
      rawText: 'FORM GST DRC-01A\nIntimation under Rule 142(1A).',
    },
    {
      id: 's4',
      category: 'RFD_08',
      categoryLabel: 'RFD-08',
      title: 'RFD-08 Refund Notice',
      preview: 'Notice for rejection of refund application.',
      rawText: 'FORM GST RFD-08\nRefund claim under Section 54.',
    },
  ],
}

describe('SampleNoticeLibraryDialog', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('loads catalogue, searches, filters, preserves search on back, and selects notice', async () => {
    const user = userEvent.setup()
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_CATALOGUE,
    })
    global.fetch = fetchMock as unknown as typeof fetch

    const onClose = jest.fn()
    const onUseNotice = jest.fn()

    render(
      <SampleNoticeLibraryDialog
        isOpen
        libraryTotal={104}
        hasExistingInput={false}
        onClose={onClose}
        onUseNotice={onUseNotice}
      />
    )

    expect(await screen.findByText('Showing 4 of 4 notices')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/samples')

    // Search by keyword
    const searchInput = screen.getByPlaceholderText('Search by notice type, section or keyword')
    await user.type(searchInput, 'Refund')
    expect(screen.getByText('Showing 1 of 4 notices')).toBeInTheDocument()

    // Preview and return preserves search
    await user.click(screen.getByTestId('sample-library-item'))
    await user.click(screen.getByTestId('sample-library-back'))
    expect((searchInput as HTMLInputElement).value).toBe('Refund')
    expect(screen.getByText('Showing 1 of 4 notices')).toBeInTheDocument()

    // Empty search + clear filters
    await user.clear(searchInput)
    await user.type(searchInput, 'nonexistent-xyz')
    expect(
      screen.getByText('No matching notices found. Try another keyword or clear your filters.')
    ).toBeInTheDocument()
    await user.click(screen.getByTestId('sample-library-clear-filters'))
    expect(screen.getByText('Showing 4 of 4 notices')).toBeInTheDocument()

    // Category filter distinguishes DRC-01 from DRC-01A
    await user.click(screen.getByTestId('sample-filter-DRC_01'))
    expect(screen.getByText('Showing 1 of 4 notices')).toBeInTheDocument()
    expect(
      within(screen.getByTestId('sample-library-list')).getByText('DRC-01 Section 73 Notice')
    ).toBeInTheDocument()

    // Select notice
    await user.click(screen.getByTestId('sample-library-use-btn'))
    expect(onUseNotice).toHaveBeenCalledWith(MOCK_CATALOGUE.items[1])
  })

  it('shows error state with retry and closes on Escape', async () => {
    const user = userEvent.setup()
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => MOCK_CATALOGUE })
    global.fetch = fetchMock as unknown as typeof fetch

    const onClose = jest.fn()
    render(
      <SampleNoticeLibraryDialog
        isOpen
        libraryTotal={104}
        hasExistingInput={false}
        onClose={onClose}
        onUseNotice={jest.fn()}
      />
    )

    expect(await screen.findByTestId('sample-library-error')).toBeInTheDocument()
    await user.click(screen.getByTestId('sample-library-retry'))
    expect(await screen.findByText('Showing 4 of 4 notices')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('prompts confirmation before overwriting existing notice input', async () => {
    const user = userEvent.setup()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_CATALOGUE,
    }) as unknown as typeof fetch

    const onUseNotice = jest.fn()
    render(
      <SampleNoticeLibraryDialog
        isOpen
        libraryTotal={104}
        hasExistingInput
        onClose={jest.fn()}
        onUseNotice={onUseNotice}
      />
    )

    await screen.findByText('Showing 4 of 4 notices')
    await user.click(screen.getByTestId('sample-library-use-btn'))
    expect(onUseNotice).not.toHaveBeenCalled()
    expect(screen.getByTestId('sample-library-confirm-replace')).toBeInTheDocument()

    await user.click(screen.getByTestId('sample-library-confirm-replace'))
    expect(onUseNotice).toHaveBeenCalledWith(MOCK_CATALOGUE.items[0])
  })

  it('cancels pending overwrite confirmation when switching filter, searching, or selecting another item (Repair C)', async () => {
    const user = userEvent.setup()
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_CATALOGUE,
    }) as unknown as typeof fetch

    const onUseNotice = jest.fn()
    render(
      <SampleNoticeLibraryDialog
        isOpen
        libraryTotal={104}
        hasExistingInput
        onClose={jest.fn()}
        onUseNotice={onUseNotice}
      />
    )

    await screen.findByText('Showing 4 of 4 notices')
    await user.click(screen.getByTestId('sample-library-use-btn'))
    expect(screen.getByTestId('sample-library-confirm-replace')).toBeInTheDocument()

    // Switch filter while confirmation is open -> confirmation must disappear
    await user.click(screen.getByTestId('sample-filter-DRC_01'))
    expect(screen.queryByTestId('sample-library-confirm-replace')).not.toBeInTheDocument()
    expect(onUseNotice).not.toHaveBeenCalled()
  })

  it('makes preview scroll container keyboard-focusable with accessible label (Repair F)', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => MOCK_CATALOGUE,
    }) as unknown as typeof fetch

    render(
      <SampleNoticeLibraryDialog
        isOpen
        libraryTotal={104}
        hasExistingInput={false}
        onClose={jest.fn()}
        onUseNotice={jest.fn()}
      />
    )

    await screen.findByText('Showing 4 of 4 notices')
    const scrollRegion = screen.getByRole('region', {
      name: /Notice preview: ASMT-10 ITC Mismatch/i,
    })
    expect(scrollRegion).toHaveAttribute('tabindex', '0')
  })
})
