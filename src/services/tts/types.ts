export type NarrationLanguage = 'en' | 'hi' | 'bn'

export interface TtsVoiceConfig {
  languageCode: 'en-IN' | 'hi-IN' | 'bn-IN'
  voiceName: string
  displayLabel: string
}

export interface TtsSynthesizeRequest {
  text: string
  language: NarrationLanguage
  signal?: AbortSignal
}

export interface TtsSynthesizeResult {
  audioBuffer: Buffer
  mimeType: 'audio/mpeg'
  provider: string
  voiceName: string
  languageCode: string
  charCount: number
  chunkCount: number
}

export interface TtsProvider {
  readonly id: string
  readonly name: string
  isConfigured(): boolean
  getVoiceConfig(language: NarrationLanguage): TtsVoiceConfig
  synthesize(req: TtsSynthesizeRequest): Promise<TtsSynthesizeResult>
}

export type TtsErrorCode =
  | 'TTS_UNAVAILABLE'
  | 'TTS_INVALID_INPUT'
  | 'TTS_AUTH_ERROR'
  | 'TTS_VOICE_UNAVAILABLE'
  | 'TTS_QUOTA_EXCEEDED'
  | 'TTS_RATE_LIMITED'
  | 'TTS_PROVIDER_ERROR'
  | 'TTS_TIMEOUT'
  | 'TTS_ABORTED'
  | 'TTS_EMPTY_AUDIO'

export class TtsServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: TtsErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'TtsServiceError'
  }
}

export const TTS_MAX_TEXT_LENGTH = 8000
export const TTS_MAX_CHUNK_CHARS = 1000
export const TTS_MAX_CHUNKS = 8
