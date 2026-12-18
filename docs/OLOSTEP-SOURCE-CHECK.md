# Official-source checks

A reference can match a catalogue entry even if the linked document is unreachable or the provision does not apply. Use the link and date to review the source with a CA. The panel cannot verify private payments, filings, amounts, the date of service or the correct legal deadline.

## What triggers each check

| Action                                          | What the app does                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browse the sample library                       | Loads a public catalogue from `/api/samples`. Previewing a sample does not start analysis or source verification.                                                                                                                                                                                                           |
| Expand a quick sample's source panel            | Reads a saved, same-origin JSON snapshot. A sample alone has no analysis ID. Opening the panel does not request a paid refresh.                                                                                                                                                                                             |
| Confirm analysis and receive a supported result | [The result screen](../src/components/NoticeModalsAndResults.tsx) mounts the panel for ASMT-10, DRC-01, GSTR-3A or DRC-01A. With an analysis ID and citations, the [panel](../src/features/official-sources/OfficialSourceCheck.tsx) automatically requests a check, even when collapsed and even with rules-only analysis. |
| Expand the result panel                         | Shows available evidence and loads the saved snapshot on first expansion. Saved evidence and automatic lookup results can differ.                                                                                                                                                                                           |

The [local grounding score](FACTS.md#extraction-and-grounding-answer-different-questions) is separate from these checks. The ordinary UI requests evidence for identifiers. It does not send generated claims for sentence-by-sentence validation.

## What goes where

1. **Browser to NoticeSaathi.** The UI posts an analysis ID, notice key and up to eight citation identifiers to [`/api/sources/verify`](../src/app/api/sources/verify/route.ts), taking sections, rules and forms in that order. When available it includes the source-check token in the body and `X-Source-Check-Token` header. The UI leaves out notice text, taxpayer details, files and the restoration map.
2. **Registry lookup.** The server deduplicates identifiers and looks for exact base provisions in the [registry](../src/features/official-sources/registry.ts). It covers Sections 29, 46, 47, 50, 61, 62, 73 and 74, Rules 68, 99 and 142, and the four forms above. Partial or unknown matches and subdivisions need review. For example, matching Rule 99 alone cannot confirm Rule 99(1).
3. **NoticeSaathi to Olostep.** For eligible matches the server selects at most three distinct allowlisted public URLs. With credentials and available quota, the [client](../src/features/official-sources/olostepClient.ts) requests Markdown for those URLs. The scrape payload contains only `url_to_scrape` and `formats`. The app keeps the analysis ID, token, citation list and private notice content out of that payload.

## Reading the evidence

- **Reference matched** means a local summary was available without a live service key. **Supporting passage found** means a configured pattern matched text retrieved from a public page. Check whether the panel says live or cached.
- **Needs review** includes unsupported identifiers and subdivisions. **Sources temporarily unavailable** or **Some source checks unavailable** means the service could not establish all requested evidence. A successful HTTP response alone does not establish support.
- Saved references show a fetch time when available. An older matching snapshot is marked after seven days. Unmatched, unavailable and unrefreshed entries can still provide a public link. For ASMT-10 the two saved versions may give different periods. Neither selects a deadline for a particular notice.

## Request budgets

A signed token binds a completed analysis, its identifiers and the server's client key for ten minutes. An analysis ID alone grants no reserved capacity. Without a valid proof, public requests use a separate budget. A valid header proof paired with mismatched request data is rejected.

The [Redis limits](../src/services/rateLimit.ts) allow up to seven analysis fetch attempts globally, three per analysis and three per client per 60 seconds. Standalone public lookups have three global attempts per 60 seconds. Outside Vercel the client key is shared. New fetches require confirmation of capacity. If confirmation fails, the server tries to cancel a delayed debit, which may otherwise remain until expiry. Process-local cache hits and reuse of in-flight work avoid extra fetches. The public URL cache defaults to one hour, configurable with `OFFICIAL_SOURCE_CACHE_TTL_MS`.

## Owner refresh

Anyone can inspect the targets offline. The default key is `asmt10`.

```bash
npm run ingest
npm run ingest -- --notice=asmt10,drc01,gstr3a,drc01a --dry-run
```

Only an owner intending to spend provider credits should set `OLOSTEP_API_KEY` in a private `.env.local` and run the following command for a selected catalogue.

```bash
node --env-file=.env.local scripts/ingest.mjs --refresh --notice=asmt10
```

The script checks up to three references per catalogue. An authorization or rate-limit error stops that catalogue. It enforces a one-hour cooldown per saved file. Inspect the excerpts, links and timestamps in [ASMT-10](../public/asmt10-sources.json), [DRC-01](../public/drc01-sources.json), [GSTR-3A](../public/gstr3a-sources.json) or [DRC-01A](../public/drc01a-sources.json) before publishing changes.

For offline checks, run `npm run test:source-refresh`. After a build, run `npm run test:e2e -- official-sources status-ui-auto-sources`. These tests use synthetic data and controlled network responses. They do not verify live availability.
