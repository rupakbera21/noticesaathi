// Runs one untrusted document in a disposable, heap-limited worker.
import { parentPort, workerData } from 'node:worker_threads'
import parse from 'pdf-parse/lib/pdf-parse.js'
let chars = 0
const pages = []
parse(new Uint8Array(workerData.bytes), {
  max: 11,
  async pagerender(page) {
    const { items } = await page.getTextContent()
    const text = renderTextItems(items).trim()
    chars += text.length + (pages.length ? 1 : 0)
    pages.push(chars <= 25000 ? text : '')
    return ''
  },
}).then(
  result => {
    if (result.numpages > 10 || chars > 25000)
      return parentPort.postMessage({
        error: 'Document exceeds 10 pages or 25,000 characters',
        status: 413,
      })
    if (pages.length !== result.numpages || !pages.length || pages.some(p => p.length < 10))
      return parentPort.postMessage({
        error: 'Incomplete or scanned pages. Transcribe and review the whole notice.',
        status: 422,
      })
    parentPort.postMessage({ text: pages.join('\n'), numPages: result.numpages })
  },
  () => parentPort.postMessage({ error: 'Unreadable PDF', status: 422 })
)

// PDF.js can split a single word or identifier into adjacent text items.
// Project each item's position onto the preceding text baseline to detect gaps,
// including baselines that are rotated on the page.
function renderTextItems(items) {
  let text = ''
  let previous = null
  for (const item of items) {
    if (!item.str) continue
    if (previous) {
      const [a, b, , , x, y] = previous.transform
      const length = Math.hypot(a, b) || 1
      const dx = item.transform[4] - x
      const dy = item.transform[5] - y
      const across = (-dx * b + dy * a) / length
      const along = (dx * a + dy * b) / length
      const gap = along - previous.width
      if (Math.abs(across) > length * 0.5) text += '\n'
      else if (gap > Math.max(1, length * 0.18) && !/\s$/.test(text) && !/^\s/.test(item.str))
        text += ' '
    }
    text += item.str
    previous = item
  }
  return text
}
