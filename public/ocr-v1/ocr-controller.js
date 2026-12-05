/* Runs the SDK in a dedicated worker so the UI can terminate its entire worker
   tree even before Tesseract finishes loading the selected languages. */
importScripts('./assets/tesseract.min.js')

let engine
self.addEventListener('message', async ({ data }) => {
  try {
    if (data.type === 'init') {
      const location = path => new URL(path, self.location.href).href
      engine = await self.Tesseract.createWorker(data.languages, self.Tesseract.OEM.LSTM_ONLY, {
        workerPath: location('./assets/tesseract-worker.min.js'),
        corePath: location('./assets/core/'),
        langPath: location('./assets/lang/'),
        workerBlobURL: false,
        cacheMethod: 'none',
        logger: message => self.postMessage({ type: 'progress', status: message.status }),
        errorHandler: () => self.postMessage({ type: 'error' }),
      })
      await engine.setParameters({ tessedit_pageseg_mode: self.Tesseract.PSM.AUTO })
      self.postMessage({ type: 'ready' })
    } else if (data.type === 'read' && engine) {
      const result = await engine.recognize(data.image, {}, { text: true, blocks: true })
      const lines = (result.data.blocks ?? []).flatMap(block =>
        block.paragraphs.flatMap(paragraph =>
          paragraph.lines.map(line => ({
            text: line.text.trim(),
            confidence: line.confidence,
            box: line.bbox,
          }))
        )
      )
      self.postMessage({ type: 'result', lines, text: result.data.text })
    }
  } catch {
    self.postMessage({ type: 'error' })
  }
})
