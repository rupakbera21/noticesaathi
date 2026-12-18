'use client'

import React, { useEffect, useRef } from 'react'

const FOCUSABLE_SELECTOR =
  'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])'

function isElementVisible(el: HTMLElement, root: HTMLElement | null): boolean {
  if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false
  if (el.closest('[inert],[aria-hidden="true"]')) return false
  let cur: HTMLElement | null = el
  while (cur && cur !== root) {
    if (cur.hidden) return false
    const style = window.getComputedStyle(cur)
    if (style.display === 'none' || style.visibility === 'hidden') return false
    cur = cur.parentElement
  }
  return true
}

export function getTabbableControls(root: HTMLElement | null): HTMLElement[] {
  if (!root) return []
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    el => el.tabIndex >= 0 && isElementVisible(el, root)
  )
}

function trapTabKey(
  e: KeyboardEvent,
  currentDialog: HTMLDivElement | null,
  controls: () => HTMLElement[]
) {
  const nodes = controls()
  const first = nodes[0]
  const last = nodes.at(-1)
  if (!first || !last) {
    e.preventDefault()
    currentDialog?.focus()
    return
  }
  if (!currentDialog?.contains(document.activeElement)) {
    e.preventDefault()
    first.focus()
    return
  }
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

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
    const currentDialog = dialog.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const controls = () => getTabbableControls(dialog.current)
    const initial = controls()[0] ?? currentDialog
    initial?.focus()

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (e.key === 'Tab') trapTabKey(e, dialog.current, controls)
      if (e.key === 'Escape') onCloseRef.current()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      const active = document.activeElement
      if (!active || active === document.body || currentDialog?.contains(active)) {
        previous?.focus()
      }
    }
  }, [isOpen, dialog])
}
