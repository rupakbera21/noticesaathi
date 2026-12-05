import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { admit, readJson, safeError, requestClient } from '@/services/admission'
import {
  isValidSourceCheckToken,
  readSourceCheckProof,
} from '@/features/official-sources/analysisToken'
import { verifyOfficialSources } from '@/features/official-sources/serverVerify'

const verifyRequestSchema = z
  .object({
    analysisId: z.string().trim().min(1).max(120),
    sourceCheckToken: z.string().max(260).optional(),
    noticeKey: z.enum(['asmt10', 'drc01', 'gstr3a', 'drc01a']).nullable().optional(),
    citations: z
      .array(
        z.object({
          identifier: z.string().trim().min(1).max(60),
        })
      )
      .max(8),
    claims: z
      .array(
        z.object({
          id: z.string().trim().min(1).max(60),
          statement: z.string().trim().min(1).max(320),
          citationIdentifier: z.string().trim().min(1).max(60),
        })
      )
      .max(4)
      .optional()
      .default([]),
  })
  .strict()

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const client = requestClient(req)
    const proofToken = req.headers.get('X-Source-Check-Token') ?? undefined
    const proof = readSourceCheckProof(proofToken, client)
    const denial = await admit(req, proof ? 'sources-verify-analysis' : 'sources-verify', false)
    if (denial) return denial

    const parsed = verifyRequestSchema.safeParse(await readJson(req))
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid source check request', issues: parsed.error.issues },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const verified =
      proofToken === parsed.data.sourceCheckToken &&
      isValidSourceCheckToken(
        proofToken,
        parsed.data.analysisId,
        parsed.data.citations.map(c => c.identifier),
        client
      )
    if (proof && !verified) {
      return NextResponse.json({ error: 'Invalid source check capability' }, { status: 400 })
    }
    const result = await verifyOfficialSources({
      analysisId: parsed.data.analysisId,
      verifiedAnalysisId: verified ? parsed.data.analysisId : undefined,
      verifiedClient: verified ? client : undefined,
      citations: parsed.data.citations,
      claims: parsed.data.claims,
    })

    return NextResponse.json(result, {
      status: 200,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (err: unknown) {
    return safeError(err)
  }
}
