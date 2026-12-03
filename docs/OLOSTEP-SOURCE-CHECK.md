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

The browser reads a single same-origin JSON asset. The only Olostep requests originate in the local operator command and contain a fixed public CBIC URL and the Markdown format. The project does not send uploaded notices, sample input, user queries, amounts, or taxpayer identifiers to Olostep. It does not use paid extraction, discovery, crawling, or automatic retries. A provider may bill attempts according to its plan; compare the dashboard balance before and after the demo, and stop after the first refresh if billing differs from the published standard-scrape rate. See [Olostep scrape docs](https://docs.olostep.com/features/scrapes).

The matching code looks for ASMT-10 and ASMT-11 reply language and the specific Rule 99 wording from these references. This is evidence extraction, not authentication or legal research automation. A successful web fetch alone does not prove legal currency, applicability, or that a deadline is known.

## Verify

- `npm run test:source-refresh` tests outbound request shape, evidence matching, and failure behavior using an injected mock transport.
- `npm run test:e2e -- official-sources` checks the collapsed and expanded flow, mobile themes, matched/fallback states, and no notice transmission while opening the evidence.
- For a sponsor demo, capture a real refresh, open the three links, and show one synthetic notice. Keep the API key and any real notices out of the frame. If Olostep does not return matching public content, show the fallback honestly and diagnose the source before posting.
