# Scanned notices and local review

## Flow and privacy boundary

- The picker and drag-and-drop share one browser intake. It validates the signature and checks the decoder, file size, PDF page count, and image dimensions. PDF.js extracts digital text page by page; pages with insufficient usable text are rendered and read by Tesseract. A small digital header or watermark does not by itself suppress OCR. A user can explicitly retry one PDF page as an image.
- Accepted inputs: digital, image-only and mixed PDF; JPEG, PNG, WebP; UTF-8 TXT. No HEIC, SVG, or HTML. The file limit is 10 MiB; the PDF limit is 10 pages. Photo headers are checked before decoding and capped at 32 megapixels and 12,000 pixels per side. Working canvases are bounded separately and pages process sequentially. Pages may still be slow on low-memory devices. The image uses decoder orientation and can be rotated 90° and reread.
- The upload experience sends no file, image, filename, review edits, or OCR text to the server. No new upload storage is introduced. Language files and workers are pulled from the same origin only. The older server PDF endpoint still accepts files if called directly; the upload UI does not call it. The app is not an offline application.
- The review keeps source lines and page numbers, original text, and edits separately in memory. OCR boxes highlight the corresponding source line when available; digital or edited pages may show text/excerpts instead. Clicking **View on page** moves focus to the local preview. Replace, cancel, and unmount release active work; obsolete results cannot replace the current upload.
- Replacements apply to the exact occurrence selected, not as a second set of appended instructions. Editing all text on a page invalidates earlier field choices for that page. The full-text editor remains the fallback for details the rules did not find. No deadline is calculated during review. Ambiguous values, duplicate values, and amount disagreements remain visible; missing values are not assumed to be zero. OCR confidence is a review signal, not legal verification.
- **Masking dependency:** This draft does not start analysis for any OCR or corrected notice. It does not add a second redaction algorithm. When guided masking is available, pass only the canonical reviewed text from `src/features/scan/review.ts` into masking, require acknowledgement of flagged issues, and preview the exact masked request before any provider/server call. Do not send originals or structured fields along with it. The tests here do not claim that the future masking, fallback, or draft chain works. Pasted text, TXT and unedited digital PDF text still use the previous analysis flow with disclosure.

## Dependencies and runtime

[Mozilla PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0) preserves the PDF text fast path, exposes page-level parsing, and can render image-only pages in the browser. [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache 2.0) runs OCR off the main thread and returns source boxes. English, Hindi, and Bengali LSTM data are supplied by the pinned [tessdata packages](https://github.com/naptha/tessdata); language data is derived from [Tesseract tessdata_best](https://github.com/tesseract-ocr/tessdata_best). The language choices are English, Hindi + English, and Bengali + English. Tesseract's model cache in browser storage is disabled; HTTP caching of public assets may still occur.

`npm run dev` and `npm run build` generate same-origin assets from the lockfile before launching Next. Do not commit generated assets. The OCR and PDF worker scripts get a narrow CSP allowance for WebAssembly; document scripts do not get that allowance. No new credentials, external OCR service, or environment variables are needed.

Stable under test does not mean universally supported: there is no measured Safari/Firefox or low-end-phone coverage. Some malformed/encrypted documents, unsupported PDF encodings, dense tables, mixed writing systems, low contrast, and skewed photos may require manual entry or a clearer copy. Table reconstruction is not guaranteed; check order and amounts against the original. English language accuracy does not imply equivalent Hindi or Bengali accuracy.

## Reproducing the checks

Use a clean install and build on Node 22.13+ (22.x) or 24+:

```bash
npm ci
npm run verify
npm run format:check
npm run test:layout
npm run test:e2e -- scanned-notice
```

The real browser regression uses only synthetic images, checks corrections and local source highlights in light/dark at 390px/1280px, and checks that no POST requests occur during scan review. It does not use mocked OCR. Download the browser evidence artifact from the PR's GitHub Actions run when available.

An optional broader fixture set uses Python with Pillow (libraqm enabled), ReportLab, and Noto Sans fonts for English, Devanagari, and Bengali:

```bash
python3 scripts/generate-scan-fixtures.py /tmp/notice-fixtures
npm run start -- --hostname 127.0.0.1
# In another terminal, using the same network namespace:
OCR_BASE_URL=http://127.0.0.1:3000 node scripts/evaluate-notice-ocr.mjs /tmp/notice-fixtures /tmp/notice-evaluation
```

The evaluator records the browser version, raw snippets from synthetic fixtures only, elapsed time, observed requests, and exact matches for the notice form, issue date, tax demand, and total stated demand. For scripts in a local environment without installed Google Chrome, point `OCR_BROWSER_PATH` (evaluation) and `PLAYWRIGHT_CHROME_PATH` (Playwright tests) at a compatible Chromium executable. Use fresh and shared browser contexts to compare startup only; this is not a throughput benchmark.

PDF pages with a large raster image are reviewed as scans even if the PDF also has selectable text. This avoids treating a digital letterhead above a scanned notice body as the entire notice. A small logo does not trigger OCR by itself.
