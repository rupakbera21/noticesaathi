# Scan and privacy integration report (historical)

This records the original integration and its test counts. For the current release, see [privacy results](PRIVACY-MASKING.md#synthetic-evaluation) and [notice evaluation](FACTS.md).

The integration is based on main at 833dd0c5027d902951bec7a91fc5e44464b0288e. It adapts the on-device document review from [PR #7](https://github.com/rupakbera21/noticesaathi/pull/7) and the guided masking work from [PR #22](https://github.com/rupakbera21/noticesaathi/pull/22), preserving their contributors' work. Neither original branch is rewritten or merged by this change.

## Problems addressed

- The scan branch deliberately blocked corrected and OCR text until masking existed. The masking branch used an older upload flow and conflicted with current main. Accepting either side wholesale would lose newer behavior.
- Restoring identifiers for display could expose them again through audio and export draft refresh, both acknowledged gaps in PR #22. Draft notes also need their own preview because they may introduce new details.
- Replacing a document or starting another case must cancel prior work and discard its review choices, mappings, notes and draft state.

## Resulting flow

1. Read PDFs, photos and TXT locally using same-origin workers and models. Keep the source preview and corrections on the device.
2. Correct text and acknowledge flagged issues. Unreadable pages must be corrected or replaced. Continue with the canonical corrected text.
3. Review suggested masks, add manual masks and inspect the exact notice text that will be sent. This applies to paste, samples and every supported file type.
4. Submit only approved text, language and the processing choice. Provider processing remains opt-in; rules remain the default.
5. Keep the masked response as the canonical result. Restore details in a separate browser display copy. Audio receives the masked explanation. Drafting receives masked fields and the exact separately approved notes. Export refresh redacts reviewed or newly edited identifiers before its server request. Local exports keep their existing review and masking controls.

Files and placeholder mappings are never attached to these requests. Unreviewed source text is not attached alongside the approved text. Explicitly shown details and information missed by the detector can still be sent.

## Behavior preserved at integration

The API route implementations, admission/quota controls, nullable amounts, deadline and total consistency logic, signed source-check tokens, official-source checks, multilingual explanations and speech-provider selection are retained. The normal upload UI no longer calls the legacy PDF API; that API remains available to direct clients with its existing guards. OCR needs no new keys or environment variables.

The document CSP retains its restrictions and audio blob support. Only the specific OCR/PDF worker responses receive the WebAssembly allowance. Generated model assets are built from pinned dependencies and excluded from git. The old unused upload component and obsolete scan-only bypass were removed. Privacy disclosures and CI browser-evidence collection were updated.

## Validation at integration

- Full verification: secret scan, lint, typecheck, documentation references, knowledge-base and dataset checks, synthetic benchmark, source-refresh tests, test coverage and production build.
- Jest: 348 tests across 50 suites; coverage thresholds passed. Global line coverage was about 87%.
- Playwright: 59 checks covering layout at four viewport sizes, current audio/source/deadline/export behavior, real OCR in both themes at 390px/1280px, corrected-text handoff, blank input, worker cancellation/replacement and mixed PDF handling.
- Privacy requests: the analysis payload equals the approved preview; draft notes equal their separate preview; locally restored canary identifiers stay out of audio, draft and export-refresh requests. Local download/copy masking controls are exercised. New-case and late-response tests guard against stale results.
- Hindi and Bengali privacy dialogs and manual masking pass browser keyboard checks. This does not replace native-speaker review.
- Synthetic privacy evaluation: 59 of 76 labelled identifiers detected automatically across 24 invented notices (77.6% recall). Manual correction covers the remaining labels. No business-fact changes across the 4 benchmark and 24 privacy notices. These are developer-written examples, not a privacy or accuracy guarantee.

Local verification uses Node 24 and Chromium 158. No live AI, speech or Olostep provider calls, real notices, production deployment or merge are included. Browser tests use synthetic inputs; the audio boundary test uses a synthetic provider failure. Real OCR runs locally in the browser.

## Original review and rollout notes

Review this integration against current main before merging. Do not merge the two older PRs afterward without comparing them to the integration, since they overlap and can restore obsolete code. No original PR is closed automatically. GitHub CI and deployment authorization must be checked on the published PR; local success does not establish deployment permission.

Safari, Firefox, low-memory phones and the broader multilingual OCR fixture benchmark were not rerun for this integration. OCR can misread amounts, order or mixed scripts. Detection still misses some unlabelled, obfuscated and table-formatted identifiers. Manual review remains necessary.
