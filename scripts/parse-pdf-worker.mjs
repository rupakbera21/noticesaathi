// Runs one untrusted document in a disposable, heap-limited worker.
import { parentPort, workerData } from 'node:worker_threads'
import parse from 'pdf-parse/lib/pdf-parse.js'
let chars = 0
const pages = []
parse(new Uint8Array(workerData.bytes), {
  max: 11,
  async pagerender(page) {
    const { items } = await page.getTextContent()
    const text = items
      .map(
        (i, index) =>
          (index && items[index - 1].transform[5] !== i.transform[5] ? '\n' : ' ') + i.str
      )
      .join('')
      .trim()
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
