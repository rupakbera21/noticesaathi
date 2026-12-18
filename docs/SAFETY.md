# Reviewing a NoticeSaathi result

Keep the original notice beside the result. The app helps you prepare questions and a draft. You or your adviser must verify the facts, decide what applies and handle filing.

## Check the amounts

Use the receipt's source text to check each figure. [Amount extraction](../src/services/extract/amounts.ts) distinguishes an explicit zero, an absent amount and an uncertain reading. Conflicting figures or unreadable values need review. The [consistency check](../src/domain/totals.ts) compares tax, interest, penalty and other charges with the stated total only when the breakdown is complete. It allows ₹1 for rounding. Agreement is an arithmetic check. It cannot establish legal liability. The receipt has no independent estimate of statutory interest or late fees.

## Check the reply date

The [extractor](../src/services/extract/deadlines.ts) compares reply instructions and the [date resolver](../src/domain/dates.ts) distinguishes stated, calculated and uncertain results.

| Synthetic notice wording                                                    | What to expect                                                                                     |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| “Reply deadline 15/01/2026” repeated in another format                      | Equivalent dates count once.                                                                       |
| “Reply deadline 15/01/2026. Payment due date is extended to 28/01/2026.”    | The reply date remains 15 January.                                                                 |
| A clear revision of the reply deadline to 28 January                        | The revision can supersede the prior reply date.                                                   |
| Two different active reply dates with no clear revision                     | An uncertain result without a confident countdown.                                                 |
| “Reply within 15 days of receipt” with no service date or explicit deadline | Check when the notice was received. The issue date cannot substitute for the missing service date. |

An issue-based period uses the notice date. Receipt-based calculation needs a service date. If an explicit date and a separately calculable reply window disagree, verify the conflict. A public source excerpt cannot resolve which date applies. See the [deadline examples](../__tests__/unit/deadlineResolution.test.ts).

## When to involve a CA

The [escalation rules](../src/domain/escalation.ts) flag fraud allegations, inspection or search references, registration cancellation, uncertain amount evidence and unclassified notices. They also flag a case when the larger of the stated total and tax demand reaches **₹5,00,000**, including equality. This threshold is an application triage setting. A warning does not establish wrongdoing, and a low-risk result does not certify a notice or draft.

Check every date, figure, attachment and statement before sharing a draft. Resolve any placeholder text. The server template treats allegations as allegations and leaves gaps for facts you must supply. [Privacy review](PRIVACY-MASKING.md) and [source evidence](OLOSTEP-SOURCE-CHECK.md) address separate risks.
