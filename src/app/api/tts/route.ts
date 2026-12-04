import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { admit, readJson, safeError } from '@/services/admission'
import {
  getSpeechProvider,
  getTtsProvider,
  normalizeSpeechText,
  TtsServiceError,
  TTS_MAX_TEXT_LENGTH,
  type NarrationLanguage,
  type TtsProvider,
} from '@/services/tts'

const ttsRequestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Explanation text is required')
      .max(TTS_MAX_TEXT_LENGTH, `Explanation text exceeds ${TTS_MAX_TEXT_LENGTH} characters`),
    language: z.enum(['en', 'hi', 'bn']),
    speechProvider: z.enum(['elevenlabs', 'google-cloud-tts']),
  })
  .strict()

let activeTtsRequests = 0
const MAX_ACTIVE_TTS = 4

async function synthesizeAudioResponse(
  provider: TtsProvider,
  normalizedText: string,
  language: NarrationLanguage,
  req: NextRequest
): Promise<NextResponse> {
  activeTtsRequests++
  try {
    const denial = await admit(req, 'tts-provider', 'tts')
    if (denial) return denial
    const result = await provider.synthesize({ text: normalizedText, language, signal: req.signal })
    return new NextResponse(new Uint8Array(result.audioBuffer), {
      status: 200,
      headers: {
        'Content-Type': result.mimeType,
        'Content-Length': String(result.audioBuffer.byteLength),
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'X-TTS-Provider': result.provider,
        'X-TTS-Voice': result.voiceName,
        'X-TTS-Language': result.languageCode,
        'X-TTS-Chunks': String(result.chunkCount),
        'X-TTS-Chars': String(result.charCount),
      },
    })
  } finally {
    activeTtsRequests--
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const denial = await admit(req, 'tts')
    if (denial) return denial

    const parsed = ttsRequestSchema.safeParse(await readJson(req))
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid narration request', issues: parsed.error.issues },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const provider = getTtsProvider()
    if (!provider.isConfigured()) {
      return NextResponse.json(
        {
          error: 'Cloud speech service is not configured on this server.',
          code: 'TTS_UNAVAILABLE',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (parsed.data.speechProvider !== provider.id) {
      return NextResponse.json(
        {
          error: 'Speech provider changed. Review the current provider before playing audio.',
          code: 'TTS_PROVIDER_CHANGED',
          speechProvider: getSpeechProvider(),
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    if (activeTtsRequests >= MAX_ACTIVE_TTS) {
      return NextResponse.json(
        { error: 'Speech service is busy. Please try again shortly.' },
        { status: 429, headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' } }
      )
    }

    const normalizedText = normalizeSpeechText(parsed.data.text, parsed.data.language)
    if (!normalizedText) {
      return NextResponse.json(
        { error: 'No speakable explanation text provided.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      )
    }

    if (normalizedText.length > TTS_MAX_TEXT_LENGTH) {
      throw new TtsServiceError(
        400,
        'TTS_INVALID_INPUT',
        `Narration text exceeds ${TTS_MAX_TEXT_LENGTH} characters.`
      )
    }

    return await synthesizeAudioResponse(provider, normalizedText, parsed.data.language, req)
  } catch (err: unknown) {
    if (err instanceof TtsServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    return safeError(err)
  }
}
