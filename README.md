# NoticeSaathi — GST Notice Copilot for Indian Small Traders

[![Next.js](https://img.shields.io/badge/Next.js-16.4.6-black)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.0.0-blue)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

NoticeSaathi helps small businesses read a GST notice, check the amounts and reply dates it states, and prepare a summary or draft for a chartered accountant (CA). Read or listen to the explanation in English, Hindi or Bengali.

[Try NoticeSaathi](https://noticesaathi.vercel.app/) · [Privacy review](docs/PRIVACY-MASKING.md) · [Evaluation results](docs/FACTS.md) · [Local setup](#local-setup)

Built for **Homingo Hack Days 2026**, LLM Apps track, Problem Statement C1, “The $15-an-hour expert”. The aim is to help a trader identify what needs attention and bring specific questions to a CA. NoticeSaathi cannot establish liability, file a response or act on your behalf.

## Try a sample or use your own notice

1. Choose one of the four quick samples or select **Browse all 104 notices**. Search by form or text, preview a synthetic notice and select **Use this notice**. Browsing and selecting samples do not start analysis.
2. If you prefer to use your own notice instead, paste text or choose a PDF, JPEG, PNG, WebP or UTF-8 TXT file. [Document reading and OCR](docs/SCANNED-NOTICES.md) run in the browser. Compare the transcript with every page and correct any errors.
3. Leave the Gemini/Groq checkbox unchecked for **rules-only analysis**. Select **Analyze GST notice** to open the privacy review. Hide details the app missed and keep amounts and reply instructions visible. Check the exact preview before confirming, or select **Back to edit** to return without submitting.
4. Compare the receipt and reply date with the original. Review any warnings with a CA. You can edit a draft and export a summary for review.

## What leaves your browser

**Confirmation sends the approved text to the NoticeSaathi server, even in rules-only mode.** Anything visible in the preview can be sent, including identifiers that detection missed. Masking reduces exposure but cannot guarantee anonymity.

| Action                      | What happens                                                                                                                                                                                                                 |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read and review             | The browser reads files, suggests identifiers and replaces hidden values with placeholders such as `[GSTIN_1]`. The original file and restoration map stay in the browser during normal intake.                              |
| Confirm analysis            | `/api/analyze` receives `noticeText`, `language` and `processing`. The server runs rules. If you opted in and quota permits, it can also send the approved text to Gemini or Groq for comparison.                            |
| View a supported result     | The app automatically checks up to eight statutory identifiers. [Official-source checks](docs/OLOSTEP-SOURCE-CHECK.md) can run even in rules-only mode. Olostep receives public URLs and a format request, never the notice. |
| Generate or refresh a draft | `/api/draft-reply` receives redacted notice fields. Notes have their own review. **Refresh Structured Draft** in the export dialog makes another server request using reviewed fields.                                       |
| Listen                      | Cloud audio requires separate consent. `/api/tts` receives the selected explanation before local restoration, its language and the selected provider. The provider receives speech-normalized text.                          |
| Copy, download or print     | The browser can restore exact placeholders. Review the output for personal details before sharing it.                                                                                                                        |

Editing a notice requires another privacy review. Replacing it, pasting text or clearing the field resets provider permission. Ordinary typing within the same text can keep the checkbox selected. [How masking, local restoration and consent work](docs/PRIVACY-MASKING.md).

## How to read a result

- **Amounts.** An explicit ₹0 differs from a missing value. Unreadable or conflicting amounts require review. The app checks a complete itemized sum against the stated total with a ₹1 rounding tolerance. It does not independently estimate interest or late fees.
- **Reply dates.** The app separates stated dates from dates calculated using a specified starting point. A receipt-based period needs evidence of service to calculate a date. For example, if a reply is due on 15 January and **payment** is extended to 28 January, the reply date stays 15 January. Conflicting reply dates without a clear revision give an uncertain result and no countdown.
- **When to ask a CA.** Flags include suspected fraud, inspection or cancellation, uncertain amounts, unclassified notices and a stated total or tax demand of **₹5,00,000 or more**. An unflagged result still needs review. See [safety and limits](docs/SAFETY.md).

## How the system works

```mermaid
flowchart TD
    A["Browser: read and correct notice"] --> B["Review what to hide"]
    B -->|Confirm preview| C["NoticeSaathi server"]
    C --> D["Rules extract the displayed facts"]
    C -.->|Opt-in and quota| E["Gemini or Groq comparison"]
    D --> F["Receipt, deadlines and explanations"]
    E -.->|Discrepancy flags| F
    F -->|Supported citations| G["Official-source check"]
    F -->|Request draft| H["Reply template"]
    F -->|Cloud speech consent| I["Speech provider"]
```

| Responsibility           | Implementation                                                                                                                                                                                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Displayed facts          | [Rule extraction](src/services/extract/ruleBasedExtract.ts) supplies the fields in both modes. Server code checks dates, totals and CA escalation.                                                                                                                   |
| Optional AI comparison   | [AiOrchestrator](src/services/ai/orchestrator.ts) tries configured Gemini first, then Groq if needed. Differences can produce flags. The model cannot replace the rule-derived fields.                                                                               |
| Explanations and replies | The [analysis route](src/app/api/analyze/route.ts) uses the rules instance for all three languages. [ReplyDrafter](src/services/ai/replyDrafter.ts) fills a server-side template with notice fields and reviewed notes. Speech synthesis only reads the explanation. |
| References               | Local search suggests related passages. [GroundingValidator](src/services/ai/groundingValidator.ts) checks identifiers against bundled entries and known forms. A match alone cannot establish whether a law applies.                                                |

If the provider request is denied before processing, the server can return HTTP 429. Retry later or choose rules-only processing. If an admitted comparison cannot get a usable extraction from either provider, the rule result can still be returned.

## Evaluation on synthetic notices

The library exposes the **104 synthetic notices** used for the primary evaluation, including 4 legacy, 80 development and 20 held-out examples. The held-out split is part of this public dataset.

| Measure                                           | Result                                                     |
| ------------------------------------------------- | ---------------------------------------------------------- |
| Notice classification and CA escalation decisions | 104/104 each                                               |
| Reply date status and exact dates                 | 104/104 statuses, 72/72 dated cases                        |
| Conflicting reply dates                           | 14/14 detected, zero false confident deadlines in this set |
| Strict stated total, including absent values      | 103/104                                                    |
| Recall against labelled sections, rules and forms | 222/223 sections, 93/100 rules, 130/130 forms              |
| Automatic masking on two separate privacy sets    | 76/76 and 348/348 labelled identifiers hidden              |

These tests do not measure accuracy on real taxpayer documents. [Benchmark methodology and known misses](docs/FACTS.md) explain why every extracted identifier can match the local catalogue even when extraction misses a reference. See [masking results by category](docs/PRIVACY-MASKING.md#synthetic-evaluation).

## Local setup

Use Node.js 22.13+ on the 22.x line or Node.js 24, with npm. No provider keys are needed for local rules-only analysis.

```bash
git clone https://github.com/rupakbera21/noticesaathi.git
cd noticesaathi
npm ci
cp .env.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). Keep secrets in your local environment or deployment settings. Never commit `.env.local`.

### Optional services

| Variables                                                                                           | When to configure them                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`                                                | Distributed request budgets for provider comparisons, cloud audio and new live source fetches. Basic rules-only analysis can use an in-process limit.                                                                                 |
| `GEMINI_API_KEY`, `GROQ_API_KEY`                                                                    | Enable the corresponding comparison providers. The current analysis route uses constructor defaults `gemini-3.5-flash-lite` and `openai/gpt-oss-120b`. It does not pass through `GEMINI_MODEL` or `GROQ_MODEL` from the example file. |
| `OLOSTEP_API_KEY`                                                                                   | Live public-source retrieval and the separate [owner refresh](docs/OLOSTEP-SOURCE-CHECK.md#owner-refresh). Saved snapshots can be read without a key.                                                                                 |
| `TTS_PROVIDER`, `GOOGLE_CLOUD_TTS_API_KEY`, `ELEVENLABS_API_KEY`                                    | Choose `google` or `elevenlabs` with the corresponding key. If unset, configured Google takes precedence over ElevenLabs. Unsupported values disable cloud speech.                                                                    |
| `ELEVENLABS_MODEL_ID`, `ELEVENLABS_VOICE_ID_EN`, `ELEVENLABS_VOICE_ID_HI`, `ELEVENLABS_VOICE_ID_BN` | Optional overrides for the default `eleven_v3` model and language-specific voices.                                                                                                                                                    |

Cloud narration has its own quota and supports up to 8,000 characters in at most eight chunks. A provider change requires fresh consent. A synthesis error does not automatically send the text to another provider. A matching browser voice may be available instead. Browser or operating-system speech services may use a network connection. See [audio privacy and provider changes](docs/PRIVACY-MASKING.md#speech-and-provider-changes).

### Tools and libraries

| Area                             | Tools                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Application                      | Next.js (package `next`), `react`, `react-dom`, TypeScript, Tailwind CSS and `zod` for schema checks                                                         |
| Document intake                  | `pdfjs-dist`, `tesseract.js`, `@tesseract.js-data/eng`, `@tesseract.js-data/hin`, `@tesseract.js-data/ben`. The separate legacy PDF worker uses `pdf-parse`. |
| Providers, retrieval and budgets | `@google/generative-ai`, `groq-sdk`, `minisearch`, `@upstash/ratelimit`, `@upstash/redis`                                                                    |
| Other declared packages          | `zustand` and `patch-package`. The active notice and its mapping use React state.                                                                            |
| Development and testing          | Antigravity assisted development. Jest, `fast-check`, `jest-axe`, `@axe-core/playwright` and `@playwright/test` cover rules and UI workflows.                |

## Verification

```bash
npm run verify
npm run format:check
npm run eval:privacy
npx playwright test --workers=2
```

`npm run verify` runs secret scanning, lint, type checks, documentation and data checks, the notice benchmark, source-refresh tests, Jest coverage and a production build. Playwright uses installed Chrome or `PLAYWRIGHT_CHROME_PATH`. Run `npm run test:layout` or `npm run test:e2e` for a subset. The browser suite uses synthetic notices and mocked external services.

`GET /api/health` reports configuration presence. For a separate live Gemini, Groq and Redis smoke test, run `node --env-file=.env.local scripts/smoke.mjs` with credentials. This contacts external services and may consume quota.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
