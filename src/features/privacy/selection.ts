/** The part of one text node that the range covers, as offsets within that node. */
function covered(range: Range, node: Node): [number, number] | null {
  if (!range.intersectsNode(node)) return null
  const from = range.startContainer === node ? range.startOffset : 0
  const to = range.endContainer === node ? range.endOffset : (node.textContent?.length ?? 0)
  return to > from ? [from, to] : null
}

/**
 * Reads the current browser selection as offsets into the original notice. Only text
 * nodes inside `[data-start]` elements count, so badges never leak into a selection.
 */
export function selectedRange(root: HTMLElement): { start: number; end: number } | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  let start = Infinity
  let end = -Infinity
  for (const element of root.querySelectorAll<HTMLElement>('[data-start]')) {
    const node = element.firstChild
    const part = node ? covered(range, node) : null
    if (!part) continue
    const base = Number(element.dataset['start'])
    start = Math.min(start, base + part[0])
    end = Math.max(end, base + part[1])
  }
  return end > start ? { start, end } : null
}
