# docs/SAFETY.md — Safety and Guardrails Design

## Core Safety Principles

1. **Not Legal Advice**: NoticeSaathi prepares, explains, and organizes; it does not represent taxpayers, file documents, or offer formal legal opinions.
2. **Sources First**: Every legal or tax assertion must cite a retrieved official chunk from the CGST Act, CGST Rules, or official CBIC circulars. The identifier validator checks exact names against the bundled catalog; it cannot establish that a passage supports a legal claim. Review applicability separately.
3. **Numbers from Code**: The receipt uses source-matched demands. Code checks complete totals with a ₹1 tolerance and labels calculated deadlines. Independent statutory interest and late-fee estimates are unavailable pending verified inputs and effective rules.
4. **Mandatory CA Escalation**: Clear, deterministic triggers mandate escalation to a qualified Chartered Accountant (CA) or tax professional:
   - Allegations of fraud, wilful misstatement, or suppression of facts (e.g., Section 74 notices)
   - Search, inspection, or seizure proceedings (Section 67)
   - Proposed cancellation or suspension of GST registration
   - High-value demands exceeding configurable risk thresholds
   - Inconsistencies or low confidence in notice extraction
5. **Data Privacy & Processing**: Files are read on-device. Corrected text goes through guided masking before the exact approved text is sent to our server. Google Gemini or Groq processing requires provider opt-in. Hidden details are restored only in the browser; narration and later draft requests use masked representations. Detection can miss details, so manual review is necessary. The legacy PDF endpoint remains available to direct clients. No persistent taxpayer profiles or notice archives are stored on application databases. Provider retention and upstream logging are unverified; client history resides in the active browser session.
6. **Prompt Injection Guardrails**: Provider extraction is compared against server-side source matches. Identifier matching does not verify legal claims.
