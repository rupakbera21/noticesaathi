import { GoogleCloudTtsProvider } from './googleCloudTtsProvider'
import type { TtsProvider } from './types'

export * from './types'
export { chunkSpeechText } from './chunkText'
export { normalizeSpeechText, escapeSsml } from './normalizeSpeechText'
export { GoogleCloudTtsProvider, GOOGLE_TTS_VOICES } from './googleCloudTtsProvider'

let customProvider: TtsProvider | null = null

export function getTtsProvider(): TtsProvider {
  return customProvider ?? new GoogleCloudTtsProvider()
}

export function _setTtsProviderForTesting(provider: TtsProvider | null): void {
  customProvider = provider
}
