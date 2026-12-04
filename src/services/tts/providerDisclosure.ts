export const SPEECH_PROVIDERS = {
  elevenlabs: {
    name: 'ElevenLabs',
    retention: 'Provider retention depends on your ElevenLabs plan.',
  },
  'google-cloud-tts': {
    name: 'Google Cloud Text-to-Speech',
    retention: 'Google does not log customer Text-to-Speech text or audio.',
  },
} as const

export type SpeechProvider = keyof typeof SPEECH_PROVIDERS
