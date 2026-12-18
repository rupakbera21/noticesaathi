# Guided privacy masking

**Before you confirm, read the entire preview.** Anything still visible can reach the server. For example, hiding a GSTIN does not hide an unlabelled signature. Select the signature or enter the exact words to hide matching occurrences. Check that the tax figures, dates and references you need are still legible.

## From input to receipt

1. Paste text, select a synthetic sample, or [read a document](SCANNED-NOTICES.md). The normal file picker reads the file in the browser. Correct OCR errors before reviewing privacy. Direct clients of the legacy `/api/parse-pdf` route send a PDF to the server. The picker does not call it.
2. The browser suggests details to hide. It can recognize GSTINs, PANs, email addresses, phone numbers, names, addresses, notice references and banking details. It checks repeated values, some spaced or hyphenated identifiers, some Hindi and Bengali labels and regional digits. Recognition does not validate an identifier.
3. Hide or reveal suggestions and add manual masks. Check names in signatures, unfamiliar labels, split table cells and OCR mistakes carefully. Context matters. A number next to “invoice” or “amount” may be intentionally skipped by the phone detector.
4. Confirm the preview to submit `noticeText`, `language` and `processing` to `/api/analyze`. The app does not attach a second copy of the original, file bytes, filename or restoration map. If nothing is hidden, the approved text can be the entire transcript.
5. The default `rules` path runs on the server. Selecting `providers` separately allows Gemini and, if needed, Groq to receive the approved text with extraction instructions. The server can refuse that mode if quota is unavailable. Neither mode disables the [identifier-only source check](OLOSTEP-SOURCE-CHECK.md) on supported results.

## Placeholders and case changes

The browser keeps a mapping such as `[GSTIN_1]` to the hidden value. Manual masks use placeholders such as `[HIDDEN_1]`. Existing placeholder numbers in the source are reserved. The display copy restores only exact known tokens. Inspect any unresolved or altered tokens before sharing.

Editing invalidates the old result and review, cancels the active analysis request and requires review again. An ordinary typed correction can keep the AI checkbox selected. Clearing the text, pasting, dropping new text, loading another sample or starting a file resets it to rules-only. After an upload finishes or scan edits change, an old replacement prompt cannot authorize overwriting the new work. Cancel a replacement to keep the current notice.

The active case and mapping live in React state. Reloading loses them. Browser theme settings and cached public worker assets are separate. Upstash tracks request budgets. The normal analysis path does not cache private results for reuse. Clearing a case cannot retract information already sent, copied or downloaded. Hosting logs and third-party retention depend on deployment and account settings.

## Drafts, exports and local copies

- **Prepare a reply.** Review any additional notes separately. The browser sends redacted structured notice fields and the approved notes to `/api/draft-reply`. The server fills a template. The browser restores matching placeholders in the displayed draft.
- **Refresh Structured Draft.** The export dialog builds a revised notice from the reviewed fields and redacts it again before requesting another draft. Newly entered identity fields receive protection, but details you revealed or the detector missed can remain visible.
- **Share a copy.** Copying, printing and downloading use the browser. These outputs may include restored personal details. Check the final content and intended recipient.

## Speech and provider changes

**Listen to explanation** has its own provider consent. The player uses the selected language's explanation before local restoration. It sends `text`, `language` and `speechProvider` to `/api/tts`. The server normalizes speech for the configured provider, ElevenLabs or Google Cloud Text-to-Speech. For example, `[GSTIN_1]` can be spoken as “GSTIN hidden”. Normalization cannot hide a visible name or number.

Consent for one cloud provider does not authorize another. If the server returns `409 TTS_PROVIDER_CHANGED`, review the new provider before playing. If the client and server versions disagree and the player asks for a reload, save needed work first. Reloading clears the current notice. When available, **Use browser voice** uses the browser or operating system, which may contact a remote service. Cloud audio responses use `private, no-store`.

## Synthetic evaluation

Run `npm run eval:privacy`. The [test](../__tests__/integration/privacyEval.test.ts) compares computed results with the [committed report](../evals/results/privacy-eval.json). Each cell below gives **automatically detected / labelled**, before any manual correction.

| Identifier | [Original, 24 notices](../evals/privacy/synthetic-privacy.json) | [Expanded, 60 notices](../evals/privacy/expanded-privacy.json) |
| ---------- | --------------------------------------------------------------: | -------------------------------------------------------------: |
| GSTIN      |                                                           12/12 |                                                          45/45 |
| PAN        |                                                             5/5 |                                                          30/30 |
| Email      |                                                             5/5 |                                                          32/32 |
| Phone      |                                                           12/12 |                                                          36/36 |
| Name       |                                                           21/21 |                                                          71/71 |
| Address    |                                                           10/10 |                                                          79/79 |
| Reference  |                                                             8/8 |                                                          26/26 |
| Bank       |                                                             3/3 |                                                          29/29 |
| **Total**  |                                                       **76/76** |                                                    **348/348** |

The historical result was 59/76 on the original set. The current detector covers all labelled letters and digits in both sets. All 76 and 348 suggestions respectively fell within labelled spans. The outbound check counted zero remaining labelled values on each set. It counts missed spans and also looks for exact raw values of at least five characters in the masked string. The separate manual-correction step adds missed phrases, so its result does not measure automatic detection.

The before/after comparison found no changes to the tested business facts across the 104 benchmark notices and both privacy sets. It checks notice type, references, amounts, reply timing and fraud indicators. These are synthetic examples with known labels. They cannot show that every detail of a real notice will be hidden.
