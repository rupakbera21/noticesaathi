# NoticeSaathi — GST Notice Copilot for Indian Small Traders

[![Next.js](https://img.shields.io/badge/Next.js-16.4.6-black)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.0.0-blue)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **NoticeSaathi** turns complex, intimidating Indian GST notices into an itemized demand breakdown in **`₹`**, plain-language explanations in English, Hindi, and Bengali, related statutory references, clear Chartered Accountant (CA) escalation advisories, and an review draft with placeholders.

---

## The Problem & The $15-an-Hour Expert

Built for **Homingo Hack Days 2026 (Track: LLM Apps — Problem Statement C1: "The $15-an-hour expert")**.

In India, millions of micro, small, and medium enterprises (MSMEs), kirana store owners, and independent traders receive GST notices such as **ASMT-10** (scrutiny of returns), **DRC-01** (show-cause notice of demand), or **GSTR-3A** (notice to return defaulters).

For an ordinary business owner:

1. **The Credential Bottleneck**: A Chartered Accountant (CA) or tax lawyer charges thousands of rupees per consultation and is often unavailable on short notice.
2. **The Countdown Trap**: GST notices have strict statutory deadlines (typically 15 to 30 days). Missing a deadline causes ex-parte penalty assessment or bank attachment.
3. **The Calculation Maze**: Demands mix basic tax, Section 50 interest (18%–24% p.a.), Section 47 late fees, and Section 73/74 penalties.
4. **The Language Barrier**: Notices are drafted in dense statutory English legalese that small traders and clerks cannot easily interpret.

**NoticeSaathi removes the credential bottleneck** by acting as a 24/7 expert copilot. It computes liabilities deterministically in code, retrieves official CBIC gazettes, explains the implications in regional languages, and drafts an official legal reply—while strictly alerting the user when a high-risk case requires a qualified human CA.

---

## Traceability to Hackathon Statement

| Hackathon Core Idea                       | NoticeSaathi Implementation                                                                                                                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ordinary worker empowered**             | A shop clerk or small business owner pastes or uploads a notice and immediately gets an itemized receipt in **`₹`**, a deadline countdown, a document checklist, and an official draft reply. |
| **Credential bottleneck removed**         | Automated triage, statutory cross-checking, and factual draft reply preparation without waiting for an expensive specialist.                                                                  |
| **Clear boundary for human escalation**   | Deterministic escalation flags for fraud allegations (§74), high demands (> ₹5,00,000), search/inspection (§67), or cancellation of registration.                                             |
| **Built with rigor and verifiable proof** | Automated evaluation benchmark suite verifying extraction accuracy, demand calculations, citation recall, and grounding against official CBIC knowledge chunks.                               |

---

## End-to-End Architecture & Processing Pipeline

![NoticeSaathi architecture diagram showing the seven stages from notice intake to response synthesis](Assets/NoticeSaathi_Architecture.png)

---

## Phase Gates Summary

| Phase       | Description                            | Deliverables                                                                                                  | Status                |
| ----------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------- |
| **Phase 0** | Scaffold, Licensing & Brand Assets     | MIT License, README, UI design token system (`docs/DESIGN.md`), custom brand SVG assets                       | **Done**              |
| **Phase 1** | Project Foundations & Infrastructure   | Next.js 16, React 19, strict TypeScript, Tailwind v4, security proxy (`src/proxy.ts`), Playwright test suite  | **Done**              |
| **Phase 2** | Deterministic Engines & Knowledge Base | Financial calculation engines (`src/domain/`), CBIC knowledge base (`data/kb/`), deterministic rule extractor | **Done**              |
| **Phase 3** | AI Layer & Grounded Legal Drafting     | Gemini 3.5 & Groq fallback ladder, circuit breaker, grounding validator, factual draft generator              | **Done**              |
| **Phase 4** | Hardening, Rate Limiting & Benchmarks  | Automated eval runner (`scripts/eval.mjs`), Upstash Redis sliding window, prompt injection testing            | **Done**              |
| **Phase 5** | User Interface & Multi-Viewport Layout | Paper bill receipt in **`₹`**, CA alert card, multilingual tabs (EN/HI/BN), full Playwright visual test pass  | **Done**              |
| **Phase 6** | Production Readiness & Verification    | Optional provider smoke checks, local quality gate (`npm run verify`), deployment documentation               | Deployment unverified |

---

## Evaluation and processing boundaries

The synthetic evaluation exercises selected form, amount and escalation cases. It does not establish accuracy on taxpayer documents or verify current legal rules. Independent interest and late-fee estimates are unavailable. Rules-only processing is the default. Optional provider comparison sends unmasked notice text to Gemini and can retry with Groq. Distributed quota admission is required for provider work. Guided masking depends on the separate scanning/review integration; no masking is performed here.

## AI Tools, Models, and Libraries

| Name                      | Type                                     | Purpose                                                                   |
| ------------------------- | ---------------------------------------- | ------------------------------------------------------------------------- |
| **Antigravity**           | AI Coding Assistant                      | Primary tool for architecting, building, and verifying the application    |
| **Gemini**                | Language Model (`gemini-3.5-flash-lite`) | Primary extraction, multilingual summarization, and reply drafting engine |
| **Groq**                  | Language Model (`openai/gpt-oss-120b`)   | Multi-tier fallback provider when Gemini is rate-limited or unavailable   |
| **Olostep**               | Web Data API                             | Fetching approved CBIC references for the ASMT-10 source check            |
| **Upstash Redis**         | Managed Redis Service                    | Distributed sliding window request budgets; no private response caching   |
| **Next.js**               | React Framework (`^16.4.6`)              | React Server Components, App Router, and Edge/Node API route handlers     |
| **React**                 | UI Library (`^19.0.0`)                   | Declarative component model and state management                          |
| **react-dom**             | React Rendering (`^19.0.0`)              | DOM rendering engine for React 19                                         |
| **@google/generative-ai** | Google Gen AI SDK (`^0.21.0`)            | Official client SDK for Google Gemini models                              |
| **groq-sdk**              | Groq SDK (`^0.9.1`)                      | High-performance inference client for fallback models                     |
| **Zod**                   | Schema Validation (`^4.6.7`)             | Strict schema validation for API inputs, outputs, and notice models       |
| **Zustand**               | State Management (`^5.0.2`)              | In-browser state for notice history and user preferences                  |
| **MiniSearch**            | Full-Text Search Engine (`^7.1.1`)       | In-memory lexical search across CBIC knowledge base chunks                |
| **pdf-parse**             | Document Extraction (`^1.1.1`)           | Text extraction from uploaded official GST notice PDFs                    |
| **@upstash/ratelimit**    | Rate Limiting (`^2.0.5`)                 | Distributed per-IP and per-route rate limiting                            |
| **@upstash/redis**        | Redis Client (`^1.34.3`)                 | Serverless HTTP Redis client for edge environments                        |
| **fast-check**            | Property Testing (`^3.23.2`)             | Property-based testing for interest and late fee calculation engines      |
| **jest-axe**              | Accessibility Testing (`^9.0.0`)         | Automated WCAG AA accessibility compliance verification                   |
| **@playwright/test**      | End-to-End Testing (`^1.49.1`)           | Multi-viewport visual and interaction testing across 4 viewports          |
| **patch-package**         | Package Patch Tool (`^8.0.1`)            | Post-install patch support for npm dependencies                           |

---

## Safety, Privacy, and Guardrails

1. **Not Legal Advice**: NoticeSaathi is an assistive tool for understanding and drafting; it does not represent taxpayers before tax authorities or file replies directly.
2. **Deterministic Financial Math**: Models are never permitted to do arithmetic. Amounts are extracted from the notice; complete totals are checked in `src/domain/`.
3. **Mandatory Human CA Escalation**: Clear visual banners mandate engaging a human professional whenever:
   - Allegations of fraud, wilful misstatement, or suppression of facts (§74) are detected.
   - Demands exceed ₹5,00,000.
   - Enforcement actions like search, seizure (§67), or cancellation of registration are threatened.
4. **Data Privacy & Processing**: Notice text is sent to our server for analysis and may be processed in-memory by Google Gemini or Groq. No taxpayer profiles or persistent records are written to an application database. Provider retention and upstream logging are unverified. Notice history resides in the user's client session.
5. **Synthetic Evaluation Data**: All testing and evaluation samples use fictional taxpayer names, synthetic business entities, and deliberate test-pattern GSTINs.

---

## Local Development & Setup

### Prerequisites

- Node.js 20.x or higher
- npm 10.x or higher

### Installation

```bash
# 1. Clone repository
git clone https://github.com/rupakbera21/noticesaathi.git
cd noticesaathi

# 2. Install dependencies
npm ci

# 3. Configure environment variables
cp .env.example .env.local

# 4. Run local development server
npm run dev
```

Visit `http://localhost:3000` to interact with NoticeSaathi.

### Environment Variables

| Variable                   | Required | Description                                                                                                                                                             | Default                 |
| -------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `GEMINI_API_KEY`           | **Yes**  | Google AI Studio API key                                                                                                                                                | —                       |
| `GROQ_API_KEY`             | **Yes**  | Groq Cloud API key                                                                                                                                                      | —                       |
| `UPSTASH_REDIS_REST_URL`   | **Yes**  | Upstash Redis REST URL                                                                                                                                                  | —                       |
| `UPSTASH_REDIS_REST_TOKEN` | **Yes**  | Upstash Redis REST Token                                                                                                                                                | —                       |
| `OLOSTEP_API_KEY`          | Optional | Olostep API key for the owner-run source refresh                                                                                                                        | —                       |
| `GEMINI_MODEL`             | Optional | Custom Gemini model                                                                                                                                                     | `gemini-3.5-flash-lite` |
| `GROQ_MODEL`               | Optional | Custom Groq model                                                                                                                                                       | `openai/gpt-oss-120b`   |
| `TTS_PROVIDER`             | Optional | Select `elevenlabs` or `google`; leave unset to keep Google when configured or use ElevenLabs when only ElevenLabs is configured (unsupported values disable cloud TTS) | —                       |
| `ELEVENLABS_API_KEY`       | Optional | ElevenLabs API key for multilingual audio                                                                                                                               | —                       |
| `ELEVENLABS_MODEL_ID`      | Optional | ElevenLabs model ID                                                                                                                                                     | `eleven_v3`             |
| `ELEVENLABS_VOICE_ID_EN`   | Optional | ElevenLabs voice ID for English                                                                                                                                         | —                       |
| `ELEVENLABS_VOICE_ID_HI`   | Optional | ElevenLabs voice ID for Hindi                                                                                                                                           | —                       |
| `ELEVENLABS_VOICE_ID_BN`   | Optional | ElevenLabs voice ID for Bengali                                                                                                                                         | —                       |
| `GOOGLE_CLOUD_TTS_API_KEY` | Optional | Google Cloud TTS API key (when `TTS_PROVIDER=google`)                                                                                                                   | —                       |

---

## ASMT-10 official-source check

Open the synthetic ASMT-10 sample and expand **Verify ASMT-10 against official GST sources**. The panel distinguishes saved references from passages fetched via Olostep, and flags differences without choosing a legal deadline. No notice text is sent to Olostep. See [refresh and demo instructions](docs/OLOSTEP-SOURCE-CHECK.md).

## Explanation Audio Narration

NoticeSaathi includes an optional **Listen to explanation** control (`src/components/ExplanationAudioPlayer.tsx`) for the displayed plain-language explanation in **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Bengali (`bn-IN`)**:

- **Speech Provider & Voices**: Server-side synthesis via `POST /api/tts` (`src/app/api/tts/route.ts`) using **ElevenLabs** (`eleven_v3`, `mp3_44100_128`) mapped to configured English, Hindi, and Bengali voice IDs (`ELEVENLABS_VOICE_ID_EN`, `ELEVENLABS_VOICE_ID_HI`, `ELEVENLABS_VOICE_ID_BN`). Requires `ELEVENLABS_API_KEY` and Upstash Redis rate limiting; keys remain strictly server-side. Cloud narration has its own distributed quota, separate from provider-backed analysis.
- **Privacy & Omitted Details**: Before the first cloud request, users are told which configured provider receives the displayed explanation after speech normalization. Normalization reads placeholders such as `[GSTIN_1]` as hidden labels (e.g., `"GSTIN hidden"`) and does not mask unmasked personal details that appear in the explanation. The narration request does not include raw notice files, uploaded PDFs, or identifier mappings. Audio is kept only in browser memory for the active case and returned with `Cache-Control: private, no-store`.
- **Provider Retention**: ElevenLabs retention is governed by the deployment's server-side ElevenLabs account plan (not guaranteed to be zero-retention). Google Cloud Text-to-Speech does not log customer TTS text or audio.
- **Browser Fallback**: When cloud TTS is unconfigured or unavailable, users can opt into their browser's `speechSynthesis` API (updated via `voiceschanged`) only if a matching language voice is installed. Browser/OS voices may use remote speech services depending on the user's device.
- **Limits**: Requests are capped at 8,000 characters (chunked at 1,000-character sentence/paragraph boundaries, max 8 chunks) and bounded by rate limits and server concurrency.
- **Configuration, upgrade migration, and rollback**: When `TTS_PROVIDER` is unset and Google credentials are configured, NoticeSaathi stays on Google even if `ELEVENLABS_API_KEY` is added, so operators can stage and verify credentials before setting `TTS_PROVIDER=elevenlabs`. If `TTS_PROVIDER` is unset and only ElevenLabs is configured, narration uses ElevenLabs. Unsupported `TTS_PROVIDER` values disable cloud TTS (`503 TTS_UNAVAILABLE`) rather than silently falling back to ElevenLabs. To pin a provider, set `TTS_PROVIDER` to `elevenlabs` or `google` and keep its credentials. There is no fallback to another provider after a synthesis error. When a server provider switch returns `409 TTS_PROVIDER_CHANGED` with the active provider, the player refreshes its consent card in place without reloading the page or carrying over prior consent. During rollout from pre-`speechProvider` clients, already-open legacy tabs receive `400` until reloaded, preventing unconsented synthesis. During a rollback to an older `/api/tts` schema (`400`), the player prompts the user with **Reload page** (noting that reloading clears the current notice) and **Use browser voice** when available. Both providers require Upstash Redis for cloud narration.

## Verification & Quality Gates

Run the complete suite of quality checks:

```bash
# Run all gates: secret-scan, lint, typecheck, kb-check, validate-dataset, eval, unit tests, and production build
npm run verify

# Run live provider smoke test
node --env-file=.env.local scripts/smoke.mjs

# Run Playwright multi-viewport layout tests
npm run test:layout
```

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.

### Local document reading and privacy review

PDF, JPEG, PNG, WebP and TXT inputs are read on the device. Correct extracted text, acknowledge flagged issues, then review the exact masked text before submitting it. Detection can miss details; use manual masking. Optional provider processing remains opt-in.

| Library                | Purpose                                 |
| ---------------------- | --------------------------------------- |
| pdfjs-dist             | Local PDF text extraction and rendering |
| tesseract.js           | Local OCR in a worker                   |
| @tesseract.js-data/eng | English OCR model                       |
| @tesseract.js-data/hin | Hindi OCR model                         |
| @tesseract.js-data/ben | Bengali OCR model                       |

See [scanned notices](docs/SCANNED-NOTICES.md) and [privacy masking](docs/PRIVACY-MASKING.md).
