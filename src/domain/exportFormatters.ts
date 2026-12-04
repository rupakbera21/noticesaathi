import type { ExportSummaryData } from './exportTypes'

interface SummarySection {
  title: string
  rows?: Array<[string, string]>
  paragraphs?: string[]
  bullets?: string[]
  codeBlock?: string
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function valueOrFallback(value: string, fallback = 'Not specified'): string {
  return value.trim() || fallback
}

function buildPersonalAndNoticeRows(summary: ExportSummaryData): Array<[string, string]> {
  const { personalDetails: p, noticeDetails: n } = summary
  return [
    ['Notice Type', `${n.noticeTypeDescription} (${n.noticeType})`],
    ['Taxpayer / Trade Name', valueOrFallback(p.taxpayerTradeName)],
    ['Taxpayer GSTIN', valueOrFallback(p.taxpayerGstin, 'Not cited')],
    ['Notice DIN / Reference', valueOrFallback(p.noticeReferenceNumber, 'Not established')],
    ['Issuing Authority', valueOrFallback(p.issuingAuthority)],
    ['Notice Date', valueOrFallback(p.noticeDate)],
    ['Date of Receipt / Service', valueOrFallback(p.serviceDate, 'Not recorded')],
    ['Tax Period', valueOrFallback(p.taxPeriod, 'Not established')],
    ['Fraud / Suppression Status', n.fraudStatusLabel],
    ['Extraction Source', n.processingProvider],
  ]
}

function buildCitationsBullets(summary: ExportSummaryData): string[] {
  const bullets: string[] = []
  const { sectionsCited, rulesCited, formsCited, references, unverifiedCitations } =
    summary.citations
  if (sectionsCited.length) bullets.push(`Sections cited: ${sectionsCited.join(', ')}`)
  if (rulesCited.length) bullets.push(`Rules cited: ${rulesCited.join(', ')}`)
  if (formsCited.length) bullets.push(`Forms cited: ${formsCited.join(', ')}`)
  for (const ref of references) {
    bullets.push(`${ref.identifier} — ${ref.title} (${ref.authority}): ${ref.sourceUrl}`)
  }
  if (unverifiedCitations.length > 0) {
    bullets.push(`Unverified references (check original portal): ${unverifiedCitations.join(', ')}`)
  }
  return bullets.length > 0 ? bullets : ['No statutory citations retrieved.']
}

function buildSummarySections(summary: ExportSummaryData): SummarySection[] {
  const grounds = summary.noticeDetails.statedGrounds.length
    ? summary.noticeDetails.statedGrounds
    : ['No explicit grounds extracted; verify against original notice.']
  const escalationBullets = summary.escalation.shouldEscalate
    ? [
        `Risk Level: ${summary.escalation.riskLevel} (CA Escalation Recommended)`,
        ...summary.escalation.reasons,
      ]
    : ['No mandatory CA escalation trigger detected under standard ₹5,00,000 triage rules.']

  return [
    {
      title: '1. Notice Details & Reviewed Personal Information',
      rows: buildPersonalAndNoticeRows(summary),
      bullets: [
        ...grounds.map(g => `Stated ground: ${g}`),
        ...summary.noticeDetails.discrepancyFlags.map(f => `Extraction flag: ${f}`),
      ],
    },
    {
      title: '2. Stated Amounts & Verification',
      rows: summary.statedAmounts.rows.map(r => [r.label, `${r.formatted} (${r.status})`]),
      paragraphs: [summary.statedAmounts.totalsNote],
      bullets: summary.statedAmounts.uncertainties,
    },
    {
      title: '3. Deadline & Uncertainties',
      rows: [
        ['Resolved Deadline', summary.deadline.summaryLabel],
        ['Status', summary.deadline.status.toUpperCase()],
        [
          'Reply Window',
          summary.deadline.replyDaysAllowed
            ? `${summary.deadline.replyDaysAllowed} days`
            : 'Not stated',
        ],
        ['Receipt-Based Anchor', summary.deadline.isReceiptBased ? 'Yes' : 'No / Not stated'],
      ],
      bullets: summary.deadline.uncertainties,
    },
    {
      title: '4. Plain-Language Explanation & CA Triage',
      paragraphs: [summary.explanation || 'No explanation generated.'],
      bullets: escalationBullets,
    },
    {
      title: '5. Statutory Citations & References',
      bullets: buildCitationsBullets(summary),
    },
    {
      title: '6. Document Checklist',
      bullets: summary.documentChecklist.map(
        item => `[${item.checked ? 'x' : ' '}] ${item.label} (${item.source})`
      ),
    },
    {
      title: '7. Questions for Your Chartered Accountant (CA)',
      bullets: summary.questionsForCa,
    },
    {
      title: '8. Editable Draft Reply (Requires Review)',
      codeBlock: summary.draftReplyText,
    },
  ]
}

export function formatExportAsMarkdown(summary: ExportSummaryData): string {
  const lines: string[] = [
    '# NoticeSaathi — GST Notice Summary & CA Preparation Package',
    '',
    `Generated: ${summary.generatedAtIso}`,
    '> **Disclaimer:** Not legal advice. Verify all facts, amounts, deadlines, and statutory applicability against the original GST notice before filing.',
    '',
  ]
  for (const section of buildSummarySections(summary)) {
    lines.push(`## ${section.title}`, '')
    if (section.rows) {
      lines.push('| Field | Value |', '| --- | --- |')
      for (const [k, v] of section.rows) lines.push(`| ${k} | ${v.replaceAll('|', '\\|')} |`)
      lines.push('')
    }
    for (const p of section.paragraphs ?? []) lines.push(p, '')
    if (section.bullets?.length) {
      for (const b of section.bullets) lines.push(`- ${b}`)
      lines.push('')
    }
    if (section.codeBlock !== undefined) {
      lines.push('```text', section.codeBlock, '```', '')
    }
  }
  return lines.join('\n')
}

export function formatExportAsText(summary: ExportSummaryData): string {
  const lines: string[] = [
    'NOTICESAATHI — GST NOTICE SUMMARY & CA PREPARATION PACKAGE',
    `Generated: ${summary.generatedAtIso}`,
    'Disclaimer: Not legal advice. Verify all facts, amounts, deadlines, and citations against the original notice.',
    '='.repeat(72),
    '',
  ]
  for (const section of buildSummarySections(summary)) {
    lines.push(section.title.toUpperCase(), '-'.repeat(section.title.length))
    for (const [k, v] of section.rows ?? []) lines.push(`${k}: ${v}`)
    for (const p of section.paragraphs ?? []) lines.push('', p)
    for (const b of section.bullets ?? []) lines.push(`* ${b}`)
    if (section.codeBlock !== undefined) lines.push('', section.codeBlock)
    lines.push('')
  }
  return lines.join('\n')
}

export function formatExportAsHtml(summary: ExportSummaryData): string {
  const sectionsHtml = buildSummarySections(summary)
    .map(section => {
      const rows = section.rows?.length
        ? `<table><tbody>${section.rows
            .map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`)
            .join('')}</tbody></table>`
        : ''
      const paras = (section.paragraphs ?? []).map(p => `<p>${escapeHtml(p)}</p>`).join('')
      const list = section.bullets?.length
        ? `<ul>${section.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
        : ''
      const code =
        section.codeBlock !== undefined ? `<pre>${escapeHtml(section.codeBlock)}</pre>` : ''
      return `<section><h2>${escapeHtml(section.title)}</h2>${rows}${paras}${list}${code}</section>`
    })
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>NoticeSaathi Summary — ${escapeHtml(summary.personalDetails.noticeReferenceNumber || summary.noticeDetails.noticeType)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #171824; max-width: 840px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.5; }
  h1 { font-size: 1.4rem; margin-bottom: 0.25rem; }
  h2 { font-size: 1.05rem; border-bottom: 1px solid #d8d8e8; padding-bottom: 0.25rem; margin-top: 1.5rem; color: #201e88; }
  .meta { color: #54576a; font-size: 0.85rem; margin-bottom: 1rem; }
  .disclaimer { background: #fffbeb; border: 1px solid #fde68a; padding: 0.75rem 1rem; border-radius: 8px; font-size: 0.85rem; }
  table { width: 100%; border-collapse: collapse; margin: 0.5rem 0 0.75rem; font-size: 0.9rem; }
  th, td { text-align: left; padding: 0.4rem 0.5rem; border-bottom: 1px solid #ededf5; vertical-align: top; }
  th { width: 34%; color: #54576a; font-weight: 600; }
  ul { margin: 0.5rem 0; padding-left: 1.25rem; font-size: 0.9rem; }
  li { margin-bottom: 0.3rem; }
  pre { background: #f7f7fb; border: 1px solid #d8d8e8; padding: 0.9rem; border-radius: 8px; white-space: pre-wrap; font-family: ui-monospace, monospace; font-size: 0.85rem; }
  @media print { body { margin: 0; } .disclaimer { border-color: #999; } }
</style>
</head>
<body>
  <h1>NoticeSaathi — GST Notice Summary &amp; CA Preparation Package</h1>
  <div class="meta">Generated: ${escapeHtml(summary.generatedAtIso)}</div>
  <div class="disclaimer"><strong>Not Legal Advice:</strong> Verify all personal details, stated amounts, deadlines, and statutory citations against the original notice before filing on the GST portal.</div>
  ${sectionsHtml}
</body>
</html>`
}
