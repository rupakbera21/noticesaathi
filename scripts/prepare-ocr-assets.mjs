import { copyFile, cp, mkdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = join(root, 'public/ocr-v1')
const modules = join(root, 'node_modules')

const copy = async (source, name) => {
  const target = join(output, name)
  await mkdir(dirname(target), { recursive: true })
  await copyFile(join(modules, source), target)
}

await rm(join(output, 'assets'), { recursive: true, force: true })

await Promise.all([
  copy('pdfjs-dist/build/pdf.worker.min.mjs', 'assets/pdf.worker.min.mjs'),
  copy('pdfjs-dist/LICENSE', 'assets/PDFJS-LICENSE'),
  copy('tesseract.js/dist/tesseract.min.js', 'assets/tesseract.min.js'),
  copy('tesseract.js/dist/tesseract.min.js.LICENSE.txt', 'assets/tesseract.min.js.LICENSE.txt'),
  copy('tesseract.js/dist/worker.min.js', 'assets/tesseract-worker.min.js'),
  copy('tesseract.js/dist/worker.min.js.LICENSE.txt', 'assets/worker.min.js.LICENSE.txt'),
  copy('tesseract.js-core/LICENSE', 'assets/TESSERACT-CORE-LICENSE'),
  ...['', '-simd', '-relaxedsimd'].map(variant =>
    copy(
      `tesseract.js-core/tesseract-core${variant}-lstm.wasm.js`,
      `assets/core/tesseract-core${variant}-lstm.wasm.js`
    )
  ),
  ...['eng', 'hin', 'ben'].map(lang =>
    copy(
      `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
      `assets/lang/${lang}.traineddata.gz`
    )
  ),
  ...['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(dir =>
    cp(join(modules, 'pdfjs-dist', dir), join(output, 'assets/pdf', dir), { recursive: true })
  ),
])
