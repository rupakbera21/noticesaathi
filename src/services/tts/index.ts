import { ElevenLabsTtsProvider } from './elevenLabsTtsProvider'
import { GoogleCloudTtsProvider } from './googleCloudTtsProvider'
import type { SpeechProvider } from './providerDisclosure'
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
  const google = new GoogleCloudTtsProvider()
  if (selected === 'google') return google

  const elevenLabs = new ElevenLabsTtsProvider()
  if (!selected && !elevenLabs.isConfigured() && google.isConfigured()) return google
  return elevenLabs
}

export function getSpeechProvider(): SpeechProvider {
  return getTtsProvider().id === 'google-cloud-tts' ? 'google-cloud-tts' : 'elevenlabs'
}

export function _setTtsProviderForTesting(provider: TtsProvider | null): void {
  customProvider = provider
}
