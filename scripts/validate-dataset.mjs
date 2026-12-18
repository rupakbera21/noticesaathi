import fs from 'fs'
import path from 'path'
import { z } from 'zod'

/**
 * validate-dataset.mjs
 * Validates synthetic notice datasets against Zod EvalDatasetSchema.
 * Enforces fictional data policy, calendar validity, uniqueness, held-out isolation,
 * and gold label completeness.
 */

const NoticeTypeSchema = z.enum([
  'ASMT_10_SCRUTINY',
  'DRC_01_DEMAND_NON_FRAUD',
  'DRC_01A',
  'DRC_01_DEMAND_FRAUD',
  'GSTR_3A_NON_FILER',
  'REG_17_REGISTRATION_CANCEL',
  'RFD_08_REFUND_SCN',
  'OTHER_GST_NOTICE',
])

const DeadlineStatusSchema = z.enum(['explicit', 'derived', 'uncertain'])

const SyntheticNoticeItemSchema = z.object({
  id: z.string().min(3),
  title: z.string().min(3),
  noticeType: NoticeTypeSchema,
  isFictional: z.literal(true),
  split: z.enum(['legacy', 'dev', 'heldout']).optional(),
  templateFamily: z.string().min(1).optional(),
  scenarioTags: z.array(z.string().min(1)).optional(),
  rawText: z.string().min(50),
  goldLabels: z.object({
    noticeType: NoticeTypeSchema,
    issuingAuthority: z.string(),
    sectionsCited: z.array(z.string()),
    rulesCited: z.array(z.string()).optional(),
    formsCited: z.array(z.string()).optional(),
    taxPeriod: z.string(),
    taxDemand: z.number().nonnegative().nullable(),
    interestDemand: z.number().nonnegative().nullable(),
    penaltyDemand: z.number().nonnegative().nullable(),
    otherDemand: z.number().nonnegative().nullable().optional(),
    totalDemand: z.number().nonnegative().nullable(),
    deadlineStatus: DeadlineStatusSchema.optional(),
    replyDeadlineDate: z.string().nullable().optional(),
    replyDaysAllowed: z.number().int().positive().nullable(),
    conflictingDeadlines: z.boolean().optional(),
    documentsRequested: z.array(z.string()),
    shouldEscalateToCA: z.boolean(),
    escalationReasons: z.array(z.string()),
  }),
})

const EvalDatasetSchema = z.object({
  schemaVersion: z.string().regex(/^\d+\.\d+\.\d+$/, 'schemaVersion must be semver (e.g. 2.0.0)'),
  instructions: z.string().min(20).optional(),
  notices: z.array(SyntheticNoticeItemSchema).min(1),
})

function isValidIsoCalendarDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}

function wordTrigrams(text) {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
  const grams = new Set()
  for (let i = 0; i <= words.length - 3; i++) {
    grams.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`)
  }
  return grams
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const g of a) if (b.has(g)) inter++
  return inter / (a.size + b.size - inter)
}

const datasetPath = path.join(process.cwd(), 'evals', 'dataset', 'synthetic-notices.json')

if (!fs.existsSync(datasetPath)) {
  console.error(`[ERROR] Dataset file not found at ${datasetPath}`)
  process.exit(1)
}

console.log('Validating synthetic notice evaluation dataset...')

try {
  const content = fs.readFileSync(datasetPath, 'utf-8')
  const json = JSON.parse(content)

  const result = EvalDatasetSchema.safeParse(json)

  if (!result.success) {
    console.error('Dataset validation failed with schema errors:')
    result.error.issues.forEach(issue => {
      console.error(`  - Path: ${issue.path.join('.')} : ${issue.message}`)
    })
    process.exit(1)
  }

  const { notices } = result.data
  const seenIds = new Set()
  const seenTexts = new Set()
  const devFamilies = new Set()
  const heldoutFamilies = new Set()
  const trigrams = []

  for (const n of notices) {
    if (seenIds.has(n.id)) {
      console.error(`[ERROR] Duplicate notice ID: ${n.id}`)
      process.exit(1)
    }
    seenIds.add(n.id)

    if (!n.isFictional) {
      console.error(`[ERROR] Notice ${n.id} has isFictional: false! Violates data safety rule.`)
      process.exit(1)
    }

    if (n.noticeType !== n.goldLabels.noticeType) {
      console.error(
        `[ERROR] Notice ${n.id} top-level noticeType does not match goldLabels.noticeType.`
      )
      process.exit(1)
    }

    const normText = n.rawText.trim().replace(/\s+/g, ' ')
    if (seenTexts.has(normText)) {
      console.error(`[ERROR] Duplicate rawText detected on notice ${n.id}.`)
      process.exit(1)
    }
    seenTexts.add(normText)

    if (
      n.goldLabels.replyDeadlineDate != null &&
      !isValidIsoCalendarDate(n.goldLabels.replyDeadlineDate)
    ) {
      console.error(
        `[ERROR] Invalid calendar replyDeadlineDate on ${n.id}: ${n.goldLabels.replyDeadlineDate}`
      )
      process.exit(1)
    }

    if (n.goldLabels.deadlineStatus) {
      if (n.goldLabels.deadlineStatus === 'uncertain' && n.goldLabels.replyDeadlineDate != null) {
        console.error(
          `[ERROR] Notice ${n.id} has deadlineStatus=uncertain but non-null replyDeadlineDate.`
        )
        process.exit(1)
      }
      if (
        (n.goldLabels.deadlineStatus === 'explicit' || n.goldLabels.deadlineStatus === 'derived') &&
        !n.goldLabels.replyDeadlineDate
      ) {
        console.error(
          `[ERROR] Notice ${n.id} has deadlineStatus=${n.goldLabels.deadlineStatus} without replyDeadlineDate.`
        )
        process.exit(1)
      }
      if (n.goldLabels.conflictingDeadlines && n.goldLabels.deadlineStatus !== 'uncertain') {
        console.error(
          `[ERROR] Notice ${n.id} has conflictingDeadlines=true but deadlineStatus=${n.goldLabels.deadlineStatus}.`
        )
        process.exit(1)
      }
    }

    if (n.split === 'dev' || n.split === 'heldout') {
      if (!n.scenarioTags || n.scenarioTags.length === 0) {
        console.error(`[ERROR] Notice ${n.id} (${n.split}) is missing scenarioTags.`)
        process.exit(1)
      }
      if (!n.templateFamily) {
        console.error(`[ERROR] Notice ${n.id} (${n.split}) is missing templateFamily.`)
        process.exit(1)
      }
      if (n.split === 'dev') devFamilies.add(n.templateFamily)
      if (n.split === 'heldout') heldoutFamilies.add(n.templateFamily)
    }

    const grams = wordTrigrams(n.rawText)
    for (const prev of trigrams) {
      if (jaccard(grams, prev.grams) > 0.96) {
        console.error(
          `[ERROR] Near-duplicate notice detected: ${n.id} is too similar to ${prev.id}.`
        )
        process.exit(1)
      }
    }
    trigrams.push({ id: n.id, grams })
  }

  for (const fam of heldoutFamilies) {
    if (devFamilies.has(fam)) {
      console.error(`[ERROR] Held-out templateFamily '${fam}' overlaps with dev set!`)
      process.exit(1)
    }
  }

  console.log(`Successfully validated ${notices.length} synthetic notices against schema.`)
  console.log('Data safety, uniqueness, calendar validity, and held-out isolation checks passed.')
} catch (err) {
  const message = err instanceof Error ? err.message : String(err)
  console.error(`Failed to parse or validate dataset: ${message}`)
  process.exit(1)
}
