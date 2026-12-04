import { chunkSpeechText } from './chunkText'
import {
  NarrationLanguage,
  TtsProvider,
  TtsServiceError,
  TtsSynthesizeRequest,
  TtsSynthesizeResult,
  TtsVoiceConfig,
  TTS_MAX_TEXT_LENGTH,
} from './types'

const GOOGLE_TTS_ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize'
const CHUNK_TIMEOUT_MS = 12_000

export const GOOGLE_TTS_VOICES: Record<NarrationLanguage, TtsVoiceConfig> = {
  en: {
    languageCode: 'en-IN',
    voiceName: 'en-IN-Neural2-A',
    displayLabel: 'English (India) — Google Cloud Neural2',
  },
  hi: {
    languageCode: 'hi-IN',
    voiceName: 'hi-IN-Neural2-A',
    displayLabel: 'Hindi (India) — Google Cloud Neural2',
  },
  bn: {
    languageCode: 'bn-IN',
    voiceName: 'bn-IN-Wavenet-A',
    displayLabel: 'Bengali (India) — Google Cloud WaveNet',
  },
}

interface GoogleTtsResponse {
  audioContent?: string
}

async function parseGoogleTtsResponse(response: Response): Promise<Buffer> {
  if (!response.ok) {
    if (response.status === 429) {
      throw new TtsServiceError(429, 'TTS_PROVIDER_ERROR', 'Speech provider rate limit reached.')
    }
    throw new TtsServiceError(
      502,
      'TTS_PROVIDER_ERROR',
      `Speech provider request failed (${response.status}).`
    )
  }

  const data = (await response.json()) as GoogleTtsResponse
  if (!data.audioContent || typeof data.audioContent !== 'string') {
    throw new TtsServiceError(502, 'TTS_EMPTY_AUDIO', 'Speech provider returned no audio.')
  }

  const buf = Buffer.from(data.audioContent, 'base64')
  if (buf.byteLength === 0) {
    throw new TtsServiceError(502, 'TTS_EMPTY_AUDIO', 'Speech provider returned empty audio.')
  }
  return buf
}

export class GoogleCloudTtsProvider implements TtsProvider {
  public readonly id = 'google-cloud-tts'
  public readonly name = 'Google Cloud Text-to-Speech'

  constructor(
    private readonly apiKey: string | undefined = process.env['GOOGLE_CLOUD_TTS_API_KEY']
  ) {}

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0)
  }

  public getVoiceConfig(language: NarrationLanguage): TtsVoiceConfig {
    return GOOGLE_TTS_VOICES[language]
  }

  public async synthesize(req: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
    if (!this.isConfigured()) {
      throw new TtsServiceError(
        503,
        'TTS_UNAVAILABLE',
        'Cloud speech service is not configured on this server.'
      )
    }

    const trimmed = req.text.trim()
    if (!trimmed) {
      throw new TtsServiceError(400, 'TTS_INVALID_INPUT', 'Narration text cannot be empty.')
    }
    if (trimmed.length > TTS_MAX_TEXT_LENGTH) {
      throw new TtsServiceError(
        400,
        'TTS_INVALID_INPUT',
        `Narration text exceeds ${TTS_MAX_TEXT_LENGTH} characters.`
      )
    }

    let chunks: string[]
    try {
      chunks = chunkSpeechText(trimmed)
    } catch (err) {
      throw new TtsServiceError(
        400,
        'TTS_INVALID_INPUT',
        err instanceof Error ? err.message : 'Explanation exceeds narration limits.'
      )
    }

    const voice = this.getVoiceConfig(req.language)
    const audioBuffers: Buffer[] = []

    for (const chunk of chunks) {
      if (req.signal?.aborted) {
        throw new TtsServiceError(499, 'TTS_ABORTED', 'Narration request cancelled.')
      }
      audioBuffers.push(await this.synthesizeChunk(chunk, voice, req.signal))
    }

    const combined = Buffer.concat(audioBuffers)
    if (combined.byteLength === 0) {
      throw new TtsServiceError(502, 'TTS_EMPTY_AUDIO', 'Speech provider returned empty audio.')
    }

    return {
      audioBuffer: combined,
      mimeType: 'audio/mpeg',
      provider: this.id,
      voiceName: voice.voiceName,
      languageCode: voice.languageCode,
      charCount: trimmed.length,
      chunkCount: chunks.length,
    }
  }

  private async synthesizeChunk(
    text: string,
    voice: TtsVoiceConfig,
    parentSignal?: AbortSignal
  ): Promise<Buffer> {
    if (parentSignal?.aborted) {
      throw new TtsServiceError(499, 'TTS_ABORTED', 'Narration request cancelled.')
    }

    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, CHUNK_TIMEOUT_MS)

    const onParentAbort = () => controller.abort()
    parentSignal?.addEventListener('abort', onParentAbort, { once: true })

    try {
      const response = await fetch(GOOGLE_TTS_ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey!,
        },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode: voice.languageCode, name: voice.voiceName },
          audioConfig: { audioEncoding: 'MP3', speakingRate: 1.0 },
        }),
      })
      return await parseGoogleTtsResponse(response)
    } catch (err) {
      if (err instanceof TtsServiceError) throw err
      if (parentSignal?.aborted) {
        throw new TtsServiceError(499, 'TTS_ABORTED', 'Narration request cancelled.')
      }
      if (timedOut) {
        throw new TtsServiceError(504, 'TTS_TIMEOUT', 'Speech synthesis timed out.')
      }
      throw new TtsServiceError(502, 'TTS_PROVIDER_ERROR', 'Speech provider unavailable.')
    } finally {
      clearTimeout(timer)
      parentSignal?.removeEventListener('abort', onParentAbort)
    }
  }
}
