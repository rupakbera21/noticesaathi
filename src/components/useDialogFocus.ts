'use client'

import React, { useEffect, useRef } from 'react'

const FOCUSABLE_SELECTOR =
  'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)'

export function useDialogFocus(
  isOpen: boolean,
  onClose: () => void,
  dialog: React.RefObject<HTMLDivElement | null>
) {
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!isOpen) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const controls = () =>
      Array.from(dialog.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? [])
    controls()[0]?.focus()

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const nodes = controls()
        const first = nodes[0]
        const last = nodes.at(-1)
        if (!dialog.current?.contains(document.activeElement)) {
          e.preventDefault()
          first?.focus()
          return
        }
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
      if (e.key === 'Escape') onCloseRef.current()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      previous?.focus()
    }
  }, [isOpen, dialog])
}
