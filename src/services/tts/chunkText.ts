import { TTS_MAX_CHUNK_CHARS, TTS_MAX_CHUNKS } from './types'

function findSentenceBoundary(window: string, maxChunkChars: number): number {
  const matches = [...window.matchAll(/[.?!।]\s+/g)]
  const minPos = Math.floor(maxChunkChars * 0.25)
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i]!
    const end = (m.index ?? 0) + m[0].length
    if (end <= maxChunkChars && end > minPos) {
      return end
    }
  }
  return -1
}

function findChunkSplitIndex(window: string, maxChunkChars: number): number {
  const paraIdx = window.lastIndexOf('\n\n')
  if (paraIdx > Math.floor(maxChunkChars * 0.35)) {
    return paraIdx + 2
  }

  const sentenceIdx = findSentenceBoundary(window, maxChunkChars)
  if (sentenceIdx !== -1) {
    return sentenceIdx
  }

  const spaceIdx = Math.max(window.lastIndexOf(' '), window.lastIndexOf('\n'))
  if (spaceIdx > 0 && spaceIdx <= maxChunkChars) {
    return spaceIdx + 1
  }

  return maxChunkChars
}

/**
 * Splits normalized speech text into bounded chunks at paragraph, sentence,
 * or whitespace boundaries without splitting numbers, dates, or dropping text.
 */
export function chunkSpeechText(
  text: string,
  maxChunkChars: number = TTS_MAX_CHUNK_CHARS,
  maxChunks: number = TTS_MAX_CHUNKS
): string[] {
  const normalized = text.trim()
  if (!normalized) return []
  if (normalized.length <= maxChunkChars) return [normalized]

  const chunks: string[] = []
  let remaining = normalized

  while (remaining.length > 0) {
    if (remaining.length <= maxChunkChars) {
      chunks.push(remaining)
      break
    }

    if (chunks.length >= maxChunks - 1) {
      throw new Error(`Explanation exceeds maximum narration chunk limit (${maxChunks} chunks)`)
    }

    const splitIdx = findChunkSplitIndex(remaining.slice(0, maxChunkChars + 1), maxChunkChars)
    const piece = remaining.slice(0, splitIdx).trim()
    if (piece) chunks.push(piece)
    remaining = remaining.slice(splitIdx).trim()
  }

  return chunks
}
