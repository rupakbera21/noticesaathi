# ASMT-10 official-source check

The feature displays three CBIC public references: the ASMT-10 to ASMT-11 reply workflow and two public versions of scrutiny-of-returns wording. The web copy is undated and the other is an April 2019 compilation. The panel also links the original notification separately so readers can distinguish it from the undated web copy. These references do not establish which provision, amendment, or service date applies. The feature does not modify notice analysis, tax calculations, or deadline computation. It currently covers ASMT-10 only and displays the sources in English.

## Owner refresh and demo

1. On the feature branch, run `npm ci` and `npm run ingest`. The latter is a dry run: it prints the three known public URLs and sends no requests.
2. Put the key in your local, gitignored `.env.local` as `OLOSTEP_API_KEY`. Do not add a `NEXT_PUBLIC_` prefix or include the key in a recording.
3. Run `node --env-file=.env.local scripts/ingest.mjs --refresh` (Node 22+). With a key already exported in your shell, use `npm run ingest -- --refresh`. The command makes up to three standard Markdown scrapes, stops on rejected authorization or rate limit, and does not retry automatically. The local artifact enforces a one-hour cooldown. The refresh is not exposed as a public route.
4. Run `npm run dev`, choose **Return mismatch (ASMT-10)**, then expand **Verify ASMT-10 against official GST sources**. The synthetic example works without another AI provider key. When the app has an ASMT-10 analysis result, the panel appears alongside its citations instead.
5. A successful fetch with a matching passage shows the excerpt and UTC collection time. If a page is unreachable or text cannot be matched, the panel labels the saved reference. Older matching snapshots are labeled after seven days. Follow the source links and confirm the exact wording before showing any result as evidence.

The refresh writes `public/asmt10-sources.json`. Only source excerpts and collection metadata are saved. Open it and inspect the excerpt and official links before publishing a generated snapshot. The checked-in default intentionally has no live fetch claims. Do not republish a provider response from a fake or test key.

## Privacy and limits

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b31ed412bb38e21a0406c3d39ee0bef888ba0ae622f62be723ba71071c375198 -->

The browser reads a same-origin saved snapshot when the panel opens. The owner command refreshes that snapshot separately. The result screen can also call the public lookup at `/api/sources/verify` with statutory identifiers. Its analysis ID correlates the response with the current screen and does not grant access or prove that an analysis ran.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a5c6368bcda2fcdd2922f372039984ac1e38fb6b331cc009ce46bd6e7cc14315 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:869122342e1956b248f329dc0d7a6a6540ff991cdad58effeefd55f6fbbbc26f -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ac2161bafd5f6a2bed91e4e0c7ffe04501761d5fbd45f1da653f4e02e04c74d4 -->

Across application instances sharing Redis, Olostep attempts are limited to seven per 60 seconds for completed analyses and three per 60 seconds for standalone public lookups. A short-lived server-signed token ties reserved capacity to the analysis, its cited identifiers, and the trusted client key. Each analysis and client may use up to three attempts per 60 seconds, with all three limits checked together in Redis. Outside Vercel the client key is shared because client-provided forwarding headers are not trusted. Requests without a valid token use the public quota. Each new fetch needs a slot; process-local cache hits and successfully admitted work already in flight use no additional slots. If Redis cannot confirm an analysis slot, the lookup skips the live fetch and attempts to cancel the debit. A cancellation marker prevents a delayed debit from reappearing. If Redis cannot confirm the cancellation, a debit can remain until the window expires. Local admission gives source lookups separate buckets so they do not consume the notice analysis fallback budget.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Olostep requests contain an allowlisted public CBIC URL and the Markdown format. Uploaded notices, sample input, user queries, amounts, and taxpayer identifiers are not sent to Olostep. The app does not use paid extraction, discovery, crawling, or automatic retries.

<!-- /coderabbit-ai-generated:v1 -->

A provider may bill attempts according to its plan; compare the dashboard balance before and after the demo, and stop after the first refresh if billing differs from the published standard-scrape rate. See [Olostep scrape docs](https://docs.olostep.com/features/scrapes).

The matching code looks for ASMT-10 and ASMT-11 reply language and the specific Rule 99 wording from these references. This is evidence extraction, not authentication or legal research automation. A successful web fetch alone does not prove legal currency, applicability, or that a deadline is known.

## Verify

- `npm run test:source-refresh` tests outbound request shape, evidence matching, and failure behavior using an injected mock transport.
- `npm run test:e2e -- official-sources` checks the collapsed and expanded flow, mobile themes, matched/fallback states, and no notice transmission while opening the evidence.
- For a sponsor demo, capture a real refresh, open the three links, and show one synthetic notice. Keep the API key and any real notices out of the frame. If Olostep does not return matching public content, show the fallback honestly and diagnose the source before posting.
