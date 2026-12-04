import { ElevenLabsTtsProvider } from './elevenLabsTtsProvider'
import { GoogleCloudTtsProvider } from './googleCloudTtsProvider'
import type { SpeechProvider } from './providerDisclosure'
import { TtsServiceError, type TtsProvider } from './types'

export * from './types'
export { chunkSpeechText } from './chunkText'
export { normalizeSpeechText, escapeSsml } from './normalizeSpeechText'
export { ElevenLabsTtsProvider } from './elevenLabsTtsProvider'
export { GoogleCloudTtsProvider, GOOGLE_TTS_VOICES } from './googleCloudTtsProvider'

let customProvider: TtsProvider | null = null

function createUnconfiguredProvider(): TtsProvider {
  return {
    id: 'unconfigured',
    name: 'Unconfigured',
    isConfigured: () => false,
    getVoiceConfig: language => ({
      languageCode: language === 'hi' ? 'hi-IN' : language === 'bn' ? 'bn-IN' : 'en-IN',
      voiceName: 'unconfigured',
      displayLabel: 'Unconfigured',
    }),
    synthesize: async () => {
      throw new TtsServiceError(
        503,
        'TTS_UNAVAILABLE',
        'Cloud speech service is not configured on this server.'
      )
    },
  }
}

export function getTtsProvider(): TtsProvider {
  if (customProvider) return customProvider
  const selected = process.env['TTS_PROVIDER']?.trim().toLowerCase()
  const google = new GoogleCloudTtsProvider()
  const elevenLabs = new ElevenLabsTtsProvider()

  if (selected === 'google') return google
  if (selected === 'elevenlabs') return elevenLabs
  if (selected) {
    return createUnconfiguredProvider()
  }

  if (google.isConfigured()) return google
  return elevenLabs
}

export function getSpeechProvider(): SpeechProvider {
  return getTtsProvider().id === 'google-cloud-tts' ? 'google-cloud-tts' : 'elevenlabs'
}

export function _setTtsProviderForTesting(provider: TtsProvider | null): void {
  customProvider = provider
}
