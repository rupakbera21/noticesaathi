import { ElevenLabsTtsProvider } from './elevenLabsTtsProvider'
import { GoogleCloudTtsProvider } from './googleCloudTtsProvider'
import type { TtsProvider } from './types'

export * from './types'
export { chunkSpeechText } from './chunkText'
export { normalizeSpeechText, escapeSsml } from './normalizeSpeechText'
export { ElevenLabsTtsProvider } from './elevenLabsTtsProvider'
export { GoogleCloudTtsProvider, GOOGLE_TTS_VOICES } from './googleCloudTtsProvider'

let customProvider: TtsProvider | null = null

export function getTtsProvider(): TtsProvider {
  if (customProvider) return customProvider
  const selected = process.env['TTS_PROVIDER']?.trim().toLowerCase()
  if (selected === 'google') {
    return new GoogleCloudTtsProvider()
  }
  return new ElevenLabsTtsProvider()
}

export function _setTtsProviderForTesting(provider: TtsProvider | null): void {
  customProvider = provider
}
