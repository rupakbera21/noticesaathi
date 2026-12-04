import React from 'react'
import { render, act } from '@testing-library/react'
import { CursorDotTrail } from '@/components/CursorDotTrail'

function createMockCanvasContext() {
  return {
    setTransform: jest.fn(),
    clearRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    arc: jest.fn(),
    stroke: jest.fn(),
    fill: jest.fn(),
    createLinearGradient: jest.fn(() => ({
      addColorStop: jest.fn(),
    })),
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
  }
}

describe('CursorDotTrail Component', () => {
  let mockCtx: ReturnType<typeof createMockCanvasContext>

  beforeEach(() => {
    document.documentElement.className = ''
    mockCtx = createMockCanvasContext()
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx as unknown as CanvasRenderingContext2D)

    if (typeof global.PointerEvent === 'undefined') {
      // @ts-expect-error Mocking PointerEvent in JSDOM
      global.PointerEvent = class extends MouseEvent {
        pointerType: string
        constructor(type: string, params: PointerEventInit = {}) {
          super(type, params)
          this.pointerType = params.pointerType || 'mouse'
        }
      }
    }

    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders a single aria-hidden, pointer-events-none canvas in document.body without activating before pointermove', () => {
    render(<CursorDotTrail />)
    const canvases = document.body.querySelectorAll('[data-testid="cursor-dot-trail"]')
    expect(canvases).toHaveLength(1)
    const canvas = canvases[0] as HTMLCanvasElement
    expect(canvas).toHaveAttribute('aria-hidden', 'true')
    expect(canvas).toHaveClass('pointer-events-none')
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)
  })

  it('activates on mouse pointermove, scales for DPR, and deactivates on mouseleave, blur, and touch', () => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 })
    render(<CursorDotTrail />)

    expect(mockCtx.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0)

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 200, clientY: 150, pointerType: 'mouse' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(true)

    act(() => {
      document.dispatchEvent(new MouseEvent('mouseleave'))
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 120, clientY: 80, pointerType: 'mouse' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(true)

    act(() => {
      window.dispatchEvent(new Event('blur'))
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 140, clientY: 90, pointerType: 'touch' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)
  })

  it('yields to native I-beam and disabled cursors over text inputs, textareas, and disabled buttons', () => {
    render(
      <div>
        <CursorDotTrail />
        <textarea data-testid="notice-input" />
        <button type="button" disabled data-testid="disabled-btn">
          Disabled
        </button>
      </div>
    )

    const textarea = document.querySelector('[data-testid="notice-input"]') as HTMLTextAreaElement
    const disabledBtn = document.querySelector('[data-testid="disabled-btn"]') as HTMLButtonElement

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 50, clientY: 50, pointerType: 'mouse' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(true)

    act(() => {
      const ev = new PointerEvent('pointermove', { clientX: 60, clientY: 60, pointerType: 'mouse' })
      Object.defineProperty(ev, 'target', { value: textarea })
      window.dispatchEvent(ev)
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 50, clientY: 50, pointerType: 'mouse' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(true)

    act(() => {
      const ev = new PointerEvent('pointermove', { clientX: 70, clientY: 70, pointerType: 'mouse' })
      Object.defineProperty(ev, 'target', { value: disabledBtn })
      window.dispatchEvent(ev)
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)
  })

  it('respects prefers-reduced-motion and cancels animation frames on unmount', () => {
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion: reduce'),
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    }))
    const rafSpy = jest.spyOn(window, 'requestAnimationFrame')

    const { unmount } = render(<CursorDotTrail />)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 200, clientY: 200, pointerType: 'mouse' })
      )
    })

    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)
    expect(rafSpy).not.toHaveBeenCalled()
    unmount()
  })

  it('draws hover ring over buttons and stops requesting frames once settled', () => {
    let now = 1000
    jest.spyOn(performance, 'now').mockImplementation(() => now)
    const rafCallbacks: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })
    const cancelSpy = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    const button = document.createElement('button')
    document.body.appendChild(button)
    document.elementFromPoint = jest.fn(() => button)

    const { unmount } = render(<CursorDotTrail />)

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerType: 'mouse' })
      )
    })

    expect(rafCallbacks.length).toBeGreaterThan(0)
    // Run frames advancing time by 16ms so the hover ring interpolates and trail expires
    for (let i = 0; i < 60 && rafCallbacks.length > 0; i++) {
      now += 16
      const cb = rafCallbacks.shift()!
      act(() => {
        cb(now)
      })
    }

    expect(mockCtx.stroke).toHaveBeenCalled()
    // Once settled, no further frame should be queued
    expect(rafCallbacks).toHaveLength(0)

    unmount()
    expect(cancelSpy).not.toHaveBeenCalled()
    button.remove()
  })

  it('cancels pending animation frame on unmount', () => {
    jest.spyOn(window, 'requestAnimationFrame').mockReturnValue(42)
    const cancelSpy = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    const { unmount } = render(<CursorDotTrail />)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 120, clientY: 120, pointerType: 'mouse' })
      )
    })

    unmount()
    expect(cancelSpy).toHaveBeenCalledWith(42)
  })

  it('adds trail points only while moving and stops requesting frames once the trail expires', () => {
    let now = 1000
    jest.spyOn(performance, 'now').mockImplementation(() => now)

    const rafCallbacks: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })

    render(<CursorDotTrail />)

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 50, clientY: 50, pointerType: 'mouse' })
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 160, clientY: 160, pointerType: 'mouse' })
      )
    })

    expect(rafCallbacks.length).toBeGreaterThan(0)
    for (let i = 0; i < 80 && rafCallbacks.length > 0; i++) {
      now += 16
      const cb = rafCallbacks.shift()!
      act(() => {
        cb(now)
      })
    }

    expect(rafCallbacks).toHaveLength(0)
  })

  it('deactivates custom cursor on scroll when a native-cursor element moves under the pointer', () => {
    const textarea = document.createElement('textarea')
    document.body.appendChild(textarea)
    document.elementFromPoint = jest.fn(() => textarea)

    render(<CursorDotTrail />)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerType: 'mouse' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(true)

    act(() => {
      window.dispatchEvent(new Event('scroll'))
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)
    textarea.remove()
  })

  it('restores native cursor if the 2D canvas context is lost', () => {
    const lostCtx = { ...createMockCanvasContext(), isContextLost: () => true }
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(lostCtx as unknown as CanvasRenderingContext2D)

    render(<CursorDotTrail />)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerType: 'mouse' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)
  })

  it('reapplies DPR canvas scale after context loss and restoration before reactivating', () => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: 2 })
    let contextLost = false
    const ctxWithLoss = { ...mockCtx, isContextLost: () => contextLost }
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(ctxWithLoss as unknown as CanvasRenderingContext2D)

    render(<CursorDotTrail />)
    const canvas = document.body.querySelector(
      '[data-testid="cursor-dot-trail"]'
    ) as HTMLCanvasElement

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerType: 'mouse' })
      )
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(true)

    contextLost = true
    act(() => {
      canvas.dispatchEvent(new Event('contextlost'))
    })
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(false)

    ctxWithLoss.setTransform.mockClear()
    contextLost = false
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 140, clientY: 140, pointerType: 'mouse' })
      )
    })

    expect(ctxWithLoss.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0)
    expect(document.documentElement.classList.contains('custom-cursor-active')).toBe(true)
  })

  it('switches to contrasting white color when hovering a same-color indigo button', () => {
    const rafCallbacks: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })

    const button = document.createElement('button')
    button.style.backgroundColor = 'rgb(67, 56, 202)'
    document.body.appendChild(button)
    document.elementFromPoint = jest.fn(() => button)

    render(<CursorDotTrail />)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerType: 'mouse' })
      )
    })

    for (let i = 0; i < 10 && rafCallbacks.length > 0; i++) {
      const cb = rafCallbacks.shift()!
      act(() => cb(performance.now() + i * 16))
    }

    expect(mockCtx.strokeStyle).toContain('rgba(255,255,255,')
    button.remove()
  })

  it('supports rgb() base colors and preserves baseColor on translucent backgrounds', () => {
    const rafCallbacks: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })

    const translucentBtn = document.createElement('button')
    translucentBtn.style.backgroundColor = 'rgba(67, 56, 202, 0.3)'
    document.body.appendChild(translucentBtn)
    document.elementFromPoint = jest.fn(() => translucentBtn)

    render(<CursorDotTrail color="rgb(16,17,26)" />)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerType: 'mouse' })
      )
    })

    for (let i = 0; i < 10 && rafCallbacks.length > 0; i++) {
      const cb = rafCallbacks.shift()!
      act(() => cb(performance.now() + i * 16))
    }

    expect(mockCtx.strokeStyle).toContain('rgba(16,17,26,')
    translucentBtn.remove()
  })

  it('switches to white when hovering an opaque rgb(16,17,26) button with matching rgb() base color', () => {
    const rafCallbacks: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })

    const darkBtn = document.createElement('button')
    darkBtn.style.backgroundColor = 'rgb(16, 17, 26)'
    document.body.appendChild(darkBtn)
    document.elementFromPoint = jest.fn(() => darkBtn)

    render(<CursorDotTrail color="rgb(16,17,26)" />)
    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 100, clientY: 100, pointerType: 'mouse' })
      )
    })

    for (let i = 0; i < 10 && rafCallbacks.length > 0; i++) {
      const cb = rafCallbacks.shift()!
      act(() => cb(performance.now() + i * 16))
    }

    expect(mockCtx.strokeStyle).toContain('rgba(255,255,255,')
    darkBtn.remove()
  })

  it('tracks pointer coordinates directly on quick moves and direction changes without spring lag', () => {
    const rafCallbacks: FrameRequestCallback[] = []
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })

    render(<CursorDotTrail />)

    act(() => {
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 40, clientY: 60, pointerType: 'mouse' })
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 310, clientY: 220, pointerType: 'mouse' })
      )
      window.dispatchEvent(
        new PointerEvent('pointermove', { clientX: 125, clientY: 95, pointerType: 'mouse' })
      )
    })

    mockCtx.arc.mockClear()
    const cb = rafCallbacks.shift()!
    act(() => cb(performance.now() + 16))

    // First rendered frame after rapid direction change draws the dot at exact pointer coordinates (125, 95) without a trailing line
    expect(mockCtx.arc).toHaveBeenCalledWith(125, 95, expect.any(Number), 0, Math.PI * 2)
    expect(mockCtx.createLinearGradient).not.toHaveBeenCalled()
  })
})
