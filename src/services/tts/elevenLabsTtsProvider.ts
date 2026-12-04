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

const ELEVENLABS_BASE_URL = 'https://api.elevenlabs.io/v1/text-to-speech'
const ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128'
const DEFAULT_MODEL_ID = 'eleven_v3'
const CHUNK_TIMEOUT_MS = 15_000

const DEFAULT_VOICE_IDS: Record<NarrationLanguage, string> = {
  en: 'ehkmHwveHNn5eiLBcJT9',
  hi: 'CFsvjsiSRcQFtKgzWpMh',
  bn: 'tjjrXn7E3t87z2yjvund',
}

const VOICE_DISPLAY_LABELS: Record<
  NarrationLanguage,
  { languageCode: TtsVoiceConfig['languageCode']; displayLabel: string }
> = {
  en: { languageCode: 'en-IN', displayLabel: 'English (India) — ElevenLabs' },
  hi: { languageCode: 'hi-IN', displayLabel: 'Hindi (India) — ElevenLabs' },
  bn: { languageCode: 'bn-IN', displayLabel: 'Bengali (India) — ElevenLabs' },
}

export interface ElevenLabsConfig {
  apiKey?: string
  modelId?: string
  voiceIds?: Partial<Record<NarrationLanguage, string>>
}

function isRealSecret(value: string | undefined): value is string {
  const trimmed = value?.trim()
  return Boolean(trimmed && !/^(your[_-]|stub|placeholder|changeme|test-key)/i.test(trimmed))
}

interface ElevenLabsErrorBody {
  detail?: {
    status?: string
    message?: string
  }
}

async function readErrorDetailStatus(response: Response): Promise<string> {
  try {
    const json = (await response.json()) as ElevenLabsErrorBody
    return (json?.detail?.status ?? '').toLowerCase()
  } catch {
    return ''
  }
}

async function mapElevenLabsError(response: Response): Promise<TtsServiceError> {
  const detailStatus = await readErrorDetailStatus(response)

  if (/quota|credit/.test(detailStatus) || response.status === 402) {
    return new TtsServiceError(
      429,
      'TTS_QUOTA_EXCEEDED',
      'Cloud speech credits are exhausted. You can still read the explanation or use a browser voice.'
    )
  }

  if (response.status === 401) {
    return new TtsServiceError(
      502,
      'TTS_AUTH_ERROR',
      'Cloud speech authentication failed. Check server API key configuration.'
    )
  }

  if (
    response.status === 403 ||
    response.status === 404 ||
    /voice|model|subscription|tier|permission/.test(detailStatus)
  ) {
    return new TtsServiceError(
      502,
      'TTS_VOICE_UNAVAILABLE',
      'Configured speech voice or model is inaccessible on this account.'
    )
  }

  if (response.status === 429) {
    return new TtsServiceError(
      429,
      'TTS_RATE_LIMITED',
      'Speech provider rate limit reached. Please wait a moment and retry.'
    )
  }

  return new TtsServiceError(
    502,
    'TTS_PROVIDER_ERROR',
    `Speech provider request failed (${response.status}).`
  )
}

async function parseElevenLabsResponse(response: Response): Promise<Buffer> {
  if (!response.ok) {
    throw await mapElevenLabsError(response)
  }

  const arrayBuffer = await response.arrayBuffer()
  const buf = Buffer.from(arrayBuffer)
  if (buf.byteLength === 0) {
    throw new TtsServiceError(502, 'TTS_EMPTY_AUDIO', 'Speech provider returned empty audio.')
  }
  return buf
}

function resolveVoiceId(lang: NarrationLanguage, override?: string): string {
  const envKey = `ELEVENLABS_VOICE_ID_${lang.toUpperCase()}`
  return override?.trim() || process.env[envKey]?.trim() || DEFAULT_VOICE_IDS[lang]
}

function resolveModelId(override?: string): string {
  return override?.trim() || process.env['ELEVENLABS_MODEL_ID']?.trim() || DEFAULT_MODEL_ID
}

export class ElevenLabsTtsProvider implements TtsProvider {
  public readonly id = 'elevenlabs'
  public readonly name = 'ElevenLabs'
  private readonly apiKey: string | undefined
  private readonly modelId: string
  private readonly voiceIds: Record<NarrationLanguage, string>

  constructor(config?: ElevenLabsConfig) {
    this.apiKey = config?.apiKey ?? process.env['ELEVENLABS_API_KEY']
    this.modelId = resolveModelId(config?.modelId)
    this.voiceIds = {
      en: resolveVoiceId('en', config?.voiceIds?.en),
      hi: resolveVoiceId('hi', config?.voiceIds?.hi),
      bn: resolveVoiceId('bn', config?.voiceIds?.bn),
    }
  }

  public isConfigured(): boolean {
    return (
      isRealSecret(this.apiKey) &&
      Boolean(this.modelId) &&
      Boolean(this.voiceIds.en && this.voiceIds.hi && this.voiceIds.bn)
    )
  }

  public getVoiceConfig(language: NarrationLanguage): TtsVoiceConfig {
    const meta = VOICE_DISPLAY_LABELS[language]
    return {
      languageCode: meta.languageCode,
      voiceName: this.voiceIds[language],
      displayLabel: meta.displayLabel,
    }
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
      audioBuffers.push(await this.synthesizeChunk(chunk, voice, req.language, req.signal))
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
    language: NarrationLanguage,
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

    const endpoint = `${ELEVENLABS_BASE_URL}/${encodeURIComponent(voice.voiceName)}?output_format=${ELEVENLABS_OUTPUT_FORMAT}`

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
          'xi-api-key': this.apiKey!.trim(),
        },
        body: JSON.stringify({
          text,
          model_id: this.modelId,
          ...(this.modelId === 'eleven_multilingual_v2' ? {} : { language_code: language }),
        }),
      })
      return await parseElevenLabsResponse(response)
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
