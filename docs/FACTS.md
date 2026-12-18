# NoticeSaathi evaluation and implementation notes

[NoticeSaathi](https://github.com/rupakbera21/noticesaathi) uses Next.js App Router, React, strict TypeScript and Tailwind CSS. The [user workflow](../README.md#what-leaves-your-browser) explains the privacy choices. This page describes the synthetic tests and how to interpret them.

## Reproduce the results

After [local setup](../README.md#local-setup), run these commands from the repository root. No live provider credentials are needed.

```bash
npm run kb:check
npm run validate:dataset
npm run eval
npm run eval:privacy
```

The [evaluation suite](../__tests__/integration/evalBenchmark.test.ts) generates `latest-eval.json` in the [results directory](../evals/results) when you run `npm run eval`. Read `overall`, `splits`, `byNoticeType` and `detailedResults`. The legacy comparison treats some missing amounts as zero. Use the strict measures in `overall` for the table below. The console reports separate challenge results. The [privacy evaluation](PRIVACY-MASKING.md#synthetic-evaluation) tests a different question.

## What the benchmark measures

The [104 synthetic notices](../evals/dataset/synthetic-notices.json) comprise 4 legacy, 80 development and 20 held-out examples. All three splits are now browsable in the sample library. The held-out label records the evaluation split. These examples are public and should not be treated as unseen data for future tuning. The library returns neutral public IDs and notice text without the scoring labels.

The benchmark runs deterministic extraction and decision rules against labelled text. It does not measure OCR accuracy, live AI performance, speech quality or correctness on real taxpayer documents.

| Measure               | Observed | Interpretation                                                  |
| --------------------- | -------: | --------------------------------------------------------------- |
| Notice type           |  104/104 | Classification agreed with the labels.                          |
| CA escalation         |  104/104 | 43 flagged and 61 unflagged as expected.                        |
| Deadline status       |  104/104 | Includes uncertain outcomes.                                    |
| Exact reply date      |    72/72 | 44 stated dates and 28 calculated dates.                        |
| Conflicting deadlines |    14/14 | Zero false confident deadlines in the primary set.              |
| Strict stated total   |  103/104 | 83 matching numeric totals and 20 cases where both were absent. |
| Missing versus zero   |  251/255 | Field-level comparisons, separate from notice totals.           |

Two legacy cases illustrate the limits of exact scoring. In `syn-gstr3a-003` the labels use zero for amounts the notice does not state. The extractor leaves them absent. In `syn-drc01a-004` the text cites Section 73(5) and the label lists Section 73. The extractor preserves the subsection.

## Extraction and grounding answer different questions

**Extraction** compares predictions with the labels. Precision divides matched references by extracted references. Recall divides matches by labelled references. These are counts across notices, so repeated references in different notices count separately.

| Reference          | Precision |  Recall |
| ------------------ | --------: | ------: |
| Sections           |   222/223 | 222/223 |
| Rules              |     93/98 |  93/100 |
| Forms              |   130/206 | 130/130 |
| All kinds combined |   445/527 | 445/453 |

An extra prediction counts against precision even if a label omits a reference present in the text. For instance, the legacy examples have no form label list. The top-level `citationRecall` field covers sections alone. Use `citationBreakdown` for the separate kinds.

**Local grounding** checks each extracted identifier against the [bundled knowledge base](../data/kb/chunks.json) or the [known form list](../src/services/ai/groundingValidator.ts). The score for a notice is the fraction matched, with zero for no citations. All 104 notices contained extracted references. All 527 extracted occurrences matched locally, giving a mean score of 100%. Eight labelled references were still missed by extraction and never entered that denominator.

- The separate frozen challenge has 10 synthetic notices and 27/27 matching references across all three kinds.
- The [grounding challenge](../evals/dataset/grounding-challenge.json) has eight grouped inputs with 21 decisions. All 11 supported identifiers matched and all 10 unsupported identifiers stayed unverified. “Unsupported” means outside this catalogue.
- The [manifest](../data/kb/manifest.json) covers 22 entries across two source hosts. The integrity check validates the bundled files. It does not check live links, amendments or legal applicability. The Section 16(2)(aa) entry uses an India Code link that previously redirected to a portal. Rule 142(1A) links to a consolidated rules document. Check the applicable version independently.

## Trace a decision in code

| Question                           | Implementation                                                                                                                                                                            |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which fields are displayed?        | [Orchestrator](../src/services/ai/orchestrator.ts) compares optional provider output and returns rule-derived fields.                                                                     |
| How are totals and dates resolved? | [Amounts](../src/services/extract/amounts.ts), [summation](../src/domain/totals.ts), [reply phrases](../src/services/extract/deadlines.ts) and [date resolution](../src/domain/dates.ts). |
| What triggers referral?            | [Escalation rules](../src/domain/escalation.ts) and [safety guidance](SAFETY.md).                                                                                                         |
| What does a source match mean?     | [Source checks and limitations](OLOSTEP-SOURCE-CHECK.md).                                                                                                                                 |
| How do I test the UI?              | Build with `npm run verify` and run `npx playwright test --workers=2`. The [browser tests](../__tests__/e2e) include the sample library, OCR, privacy, draft, audio and export paths.     |
