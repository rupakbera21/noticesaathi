import { admit, readJson, safeError, requestClient } from '@/services/admission'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { AiOrchestrator, type OrchestrationResult } from '@/services/ai/orchestrator'
import { RetrievalEngine } from '@/services/retrieval/retrievalEngine'
import { evaluateEscalation } from '@/domain/escalation'
import { checkTotalsConsistency } from '@/domain/totals'
import { resolveNoticeDeadline } from '@/domain/dates'
import { createSourceCheckToken } from '@/features/official-sources/analysisToken'
import { KbChunk } from '@/schemas/kb'
import chunksData from '../../../../data/kb/chunks.json'

const requestSchema = z.object({
  noticeText: z
    .string()
    .trim()
    .min(20, 'Notice text is too short')
    .max(25000, 'Notice text exceeds 25,000 characters'),
  processing: z.enum(['rules', 'providers']).default('rules'),
  language: z.enum(['en', 'hi', 'bn']).default('en'),
})

const kbChunks = chunksData as unknown as KbChunk[]
const retrievalEngine = new RetrievalEngine(kbChunks)

const rules = new AiOrchestrator({ kbChunks })
let active = 0
const orchestrator = new AiOrchestrator({
  geminiApiKey: process.env.GEMINI_API_KEY,
  groqApiKey: process.env.GROQ_API_KEY,
  kbChunks,
})

export async function POST(req: NextRequest) {
  try {
    const denial = await admit(req, 'analyze')
    if (denial) return denial
    const body = await readJson(req)
    const parsed = requestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', issues: parsed.error.issues },
        { status: 400 }
      )
    }

    const { noticeText, language } = parsed.data
    const paid = parsed.data.processing === 'providers'
    if (paid) {
      const denied = await admit(req, 'provider', true)
      if (denied) return denied
    }
    if (paid && active >= 2)
      return NextResponse.json(
        { error: 'Providers busy' },
        { status: 429, headers: { 'Retry-After': '10' } }
      )
    if (paid) active++
    const orchResult = await (paid ? orchestrator : rules)
      .extractNoticeFacts(noticeText, req.signal)
      .finally(() => {
        if (paid) active--
      })
    return await analysisResponse(orchResult, language, requestClient(req))
  } catch (err: unknown) {
    return safeError(err)
  }
}

function sourceCheckDetails(notice: OrchestrationResult['notice'], client: string) {
  const analysisId = crypto.randomUUID()
  const identifiers = [...notice.sectionsCited, ...notice.rulesCited, ...notice.formsCited]
    .filter(Boolean)
    .slice(0, 8)
    .map(identifier => identifier.trim())
  return { analysisId, sourceCheckToken: createSourceCheckToken(analysisId, identifiers, client) }
}

async function analysisResponse(orchResult: OrchestrationResult, language: string, client: string) {
  const n = orchResult.notice
  const phrase = n.deadlinePhrase ?? ''
  const issueAnchor =
    /\b(?:from|of)\s+(?:the\s+)?(?:date of (?:this |the )?notice|issue date|date of issue)\b/i.test(
      phrase
    )
  const receiptAnchor = /\b(?:from|of)\s+(?:the\s+)?(?:date of\s+)?(?:receipt|service)\b/i.test(
    phrase
  )
  // Keep the explanation and draft aligned with the window actually being resolved.
  n.isReceiptBased = receiptAnchor && !issueAnchor
  const deadline = resolveNoticeDeadline({
    ...n,
    noticeDate: issueAnchor && !receiptAnchor ? n.noticeDate : null,
    serviceDate: receiptAnchor && !issueAnchor ? n.serviceDate : null,
    isReceiptBased: receiptAnchor,
  })

  orchResult.notice.resolvedDeadline = { status: deadline.status, date: deadline.formattedDate }
  const escalation = evaluateEscalation(orchResult.notice)
  const totals = checkTotalsConsistency({
    taxDemand: orchResult.notice.taxDemand,
    interestDemand: orchResult.notice.interestDemand,
    penaltyDemand: orchResult.notice.penaltyDemand,
    otherDemand: orchResult.notice.otherDemand,
    statedTotal: orchResult.notice.totalStatedDemand,
  })

  const query = [
    ...orchResult.notice.sectionsCited,
    ...orchResult.notice.formsCited,
    orchResult.notice.noticeTypeDescription,
  ].join(' ')
  const citations = retrievalEngine.search(query, 3).map(r => ({
    id: r.chunk.id,
    identifier: r.chunk.identifier,
    title: r.chunk.title,
    contentSnippet: r.chunk.content.slice(0, 180) + '...',
    sourceUrl: r.chunk.sourceUrl,
    authority: r.chunk.authority,
  }))

  const citationsSummary = citations.map(c => `[${c.identifier}] ${c.title}`).join('; ')
  const explanations = Object.fromEntries(
    await Promise.all(
      (['en', 'hi', 'bn'] as const).map(async lang => [
        lang,
        await rules.generateExplanation(orchResult.notice, citationsSummary, lang),
      ])
    )
  )
  const explanation = explanations[language]
  return NextResponse.json({
    success: true,
    ...sourceCheckDetails(n, client),
    notice: orchResult.notice,
    orchestration: {
      providerUsed: orchResult.providerUsed,
      modelName: orchResult.modelName,
      latencyMs: orchResult.latencyMs,
      discrepancyFlags: orchResult.discrepancyFlags,
      grounding: orchResult.grounding,
    },
    deadline: {
      status: deadline.status,
      formattedDate: deadline.formattedDate,
      remainingDays: deadline.remainingDays,
      isExpired: deadline.isExpired,
      message: deadline.message,
    },
    totals,
    interestCalc: null,
    explanations,
    escalation,
    citations,
    explanation,
  })
}
