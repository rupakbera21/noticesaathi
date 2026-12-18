import React from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NoticeAnalyzer } from '@/components/NoticeAnalyzer'

jest.mock('@/features/official-sources/OfficialSourceCheck', () => ({
  OfficialSourceCheck: () => <div data-testid="mock-official-source" />,
}))

describe('NoticeAnalyzer Repairs A & B (unfinished scan protection & provider reset)', () => {
  it('resets processing opt-in from providers to rules when loading a different sample (Repair B)', async () => {
    const user = userEvent.setup()
    render(<NoticeAnalyzer speechProvider="elevenlabs" libraryTotal={104} />)

    // Load quick sample A and opt in to providers
    await user.click(screen.getByTestId('sample-asmt10-btn'))
    const checkbox = screen.getByRole('checkbox', { name: /Allow Gemini/i }) as HTMLInputElement
    await user.click(checkbox)
    expect(checkbox.checked).toBe(true)

    // Switch to another quick sample -> must reset processing to rules (unchecked)
    await user.click(screen.getByTestId('sample-gstr3a-btn'))
    expect(checkbox.checked).toBe(false)

    // Re-enable providers, edit the SAME notice -> must keep providers checked
    await user.click(checkbox)
    expect(checkbox.checked).toBe(true)
    const textarea = screen.getByTestId('notice-input-textarea')
    await user.type(textarea, '\nEdited line')
    expect(checkbox.checked).toBe(true)
  })

  it('prompts before replacing an unfinished scan or edited text via quick sample or custom event (Repair A)', async () => {
    const user = userEvent.setup()
    render(<NoticeAnalyzer speechProvider="elevenlabs" libraryTotal={104} />)

    const textarea = screen.getByTestId('notice-input-textarea') as HTMLTextAreaElement
    await user.type(textarea, 'Unfinished taxpayer notice draft with 25+ chars')

    // Click quick sample -> should ask confirmation instead of silently overwriting
    await user.click(screen.getByTestId('sample-asmt10-btn'))
    expect(screen.getByTestId('quick-sample-confirm-replace')).toBeInTheDocument()
    expect(textarea.value).toContain('Unfinished taxpayer notice draft')

    // Cancel keeps original text
    await user.click(screen.getByRole('button', { name: 'Keep current' }))
    expect(textarea.value).toContain('Unfinished taxpayer notice draft')

    // Custom event also respects work-to-lose guard
    act(() => {
      window.dispatchEvent(new CustomEvent('noticesaathi:load-sample', { detail: 'gstr3a' }))
    })
    expect(screen.getByTestId('quick-sample-confirm-replace')).toBeInTheDocument()
    await user.click(screen.getByTestId('quick-sample-confirm-replace'))
    expect(textarea.value).toContain('FORM GST GSTR-3A')
  })
})
