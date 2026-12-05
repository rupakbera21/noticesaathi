import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { ExtractedNoticeSchema } from '@/schemas/notice'
import { ReplyDrafter } from '@/services/ai/replyDrafter'
import { RetrievalEngine } from '@/services/retrieval/retrievalEngine'
import { KbChunk } from '@/schemas/kb'
import chunksData from '../../../../data/kb/chunks.json'

const requestSchema = z.object({
  notice: ExtractedNoticeSchema,
  userNotes: z.string().max(2000).optional(),
})

// A masked notice (snippet up to 20,000 characters) plus notes fits well within this.
const MAX_BODY_CHARS = 100_000

const retrievalEngine = new RetrievalEngine(chunksData as unknown as KbChunk[])
const drafter = new ReplyDrafter()

export async function POST(req: NextRequest) {
  try {
    const raw = await req.text()
    if (raw.length > MAX_BODY_CHARS) {
      return NextResponse.json({ error: 'Draft request is too large' }, { status: 413 })
    }
    const body = JSON.parse(raw)
    const parsed = requestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid draft request', issues: parsed.error.issues },
        { status: 400 }
      )
    }

    const { notice, userNotes } = parsed.data

    // Retrieve relevant citations for grounding reply
    const query = [
      ...notice.sectionsCited,
      ...notice.formsCited,
      notice.noticeTypeDescription,
    ].join(' ')
    const citations = retrievalEngine.search(query, 2)
    const citationsSummary = citations
      .map(c => `• ${c.chunk.identifier} (${c.chunk.title}): ${c.chunk.content.slice(0, 150)}...`)
      .join('\n')

    const draft = await drafter.generateReply(notice, citationsSummary, userNotes)

    return NextResponse.json({
      success: true,
      draft,
      citationsCount: citations.length,
    })
  } catch {
    // The error is not returned or logged: its message can echo notice text.
    return NextResponse.json({ error: 'Failed to draft reply' }, { status: 500 })
  }
}
