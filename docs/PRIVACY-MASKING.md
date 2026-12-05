# Guided privacy masking

Before any AI request, the user reviews suggested identifying details, hides or shows them, and sees
the exact notice text that will be submitted. These are suggestions. They can miss details and do
not show that an identifier is valid or that a notice is genuine.

## Data flow

| Step                                    | Where it runs                                 | What leaves the browser                                         |
| --------------------------------------- | --------------------------------------------- | --------------------------------------------------------------- |
| Paste, sample, PDF, image or TXT intake | Browser, with same-origin worker/model assets | Nothing from the document                                       |
| OCR correction and privacy review       | Browser                                       | Nothing                                                         |
| Analysis                                | /api/analyze                                  | Exactly the approved noticeText, language and processing choice |
| Optional AI extraction/comparison       | Server, only with provider consent            | Approved masked text and fixed instructions                     |
| Draft reply                             | /api/draft-reply                              | Masked notice fields and separately reviewed notes              |
| Audio, on confirmation                  | /api/tts                                      | Masked explanation for the selected language                    |
| Export draft refresh                    | /api/draft-reply                              | Redacted reviewed notice fields                                 |
| Display, copy, download, printing       | Browser                                       | No request needed for local restoration                         |

The older server PDF parsing endpoint remains available to direct clients; the normal upload UI never calls it. Anything deliberately shown, missed by detection, and left visible in the preview can be sent. OCR and masking are assistance, not a privacy guarantee or legal verification. Draft replies currently use server templates. The current source-check route receives catalogue identifiers and a signed analysis token, not original documents.

## What is detected

- GSTIN (a GSTIN match covers the PAN inside it) and PAN
- Email addresses
- Indian mobile numbers (+91, 91 or 0 prefix; solid, 5+5 or 3+3+4); bare numbers are marked
  "please check", and are skipped next to words such as invoice, challan, amount or `Rs`
- Names after labels such as "Legal Name", "Trade Name" or "M/s"
- Addresses after labels such as "Address" or "Principal Place of Business"
- Notice references, DINs, ARNs and case IDs after their labels
- Bank account numbers and IFSC codes after their labels
- Some Hindi and Bengali labels, and Devanagari or Bengali digits

A value found once is hidden wherever it repeats.

## Known gaps

- Names and addresses without a label, including "To," blocks and signature blocks
- Labels without a separator, table layouts using `|`, and addresses wrapped without commas
- Identifiers broken up by spaces, hyphens or "(at)"
- Most landline and foreign numbers without a recognised label
- Hindi and Bengali label coverage is partial
- Dates, amounts, tax periods and the issuing office are deliberately left visible

Manual masking (select text, or type the exact words) hides every matching occurrence.

## Placeholders, mapping and clearing

Placeholders look like `[GSTIN_1]`; manual selections use `[HIDDEN_1]`. Numbers already present in
the user's text are skipped. The mapping from placeholder to original is held in React state and is
never put into a request. Results and drafts are restored in the browser by exact match only.
Altered or unknown placeholders stay visible and are flagged.

Clearing the notice, choosing another sample or file, or reloading discards the case. Editing the
text discards the review, cancels any request in flight, and requires a new review. A displayed
result keeps its own mapping until it is replaced or cleared. Closing the page discards everything.

## Persistence, caching, logging

Case text and mappings live in React state and are not written to browser storage. OCR model caching in browser storage is disabled; public worker/model assets can be cached by HTTP. Existing theme preferences remain separate. Private analysis/audio response caching stays disabled. Existing Redis admission and quota counters remain active and do not store notice content. Hosting and provider retention remain outside this repository and unverified.

## Synthetic evaluation

Run `npm run eval:privacy`. Input: `evals/privacy/synthetic-privacy.json`. Report:
`evals/results/privacy-eval.json`. A labelled identifier counts as detected only if all its letters
and digits are hidden. A suggestion counts as correct only if its letters and digits lie inside
labelled identifiers.

| Category  | Labelled | Detected automatically |
| --------- | -------- | ---------------------- |
| GSTIN     | 12       | 11                     |
| PAN       | 5        | 4                      |
| Email     | 5        | 4                      |
| Phone     | 12       | 10                     |
| Name      | 21       | 14                     |
| Address   | 10       | 5                      |
| Reference | 8        | 8                      |
| Bank      | 3        | 3                      |
| **Total** | **76**   | **59**                 |

- Automatic: recall 77.6%, precision 100% (59 of 59 suggestions); 17 labelled identifiers remained
  in outbound text across 24 synthetic test notices.
- After adding each missed value by hand: 0 labelled identifiers leaked across 24 synthetic test
  notices. This follows from the method and says nothing about automatic detection.
- Extraction invariants on 4 benchmark and 24 privacy notices: no changes to notice type, amounts, dates, sections, rules or forms in the current synthetic evaluation. Identifiers are expected to become placeholders.

The set is small and was written alongside the detector, so it is not an independent measure.
