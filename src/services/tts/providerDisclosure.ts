export const SPEECH_PROVIDERS = {
  elevenlabs: {
    name: 'ElevenLabs',
    retention:
      'Retention is governed by this deployment’s server-side ElevenLabs account plan and is not guaranteed to be zero-retention.',
  },
  'google-cloud-tts': {
    name: 'Google Cloud Text-to-Speech',
    retention: 'Google does not log customer Text-to-Speech text or audio.',
  },
} as const

export type SpeechProvider = keyof typeof SPEECH_PROVIDERS
