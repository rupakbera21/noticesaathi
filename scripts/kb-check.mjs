import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

/**
 * kb-check.mjs
 * Validates data/kb/chunks.json against data/kb/manifest.json
 * Verifies checksums, missing/unexpected/changed chunks, and source metadata.
 */

const chunksPath = path.join(process.cwd(), 'data', 'kb', 'chunks.json')
const manifestPath = path.join(process.cwd(), 'data', 'kb', 'manifest.json')

if (!fs.existsSync(chunksPath)) {
  console.error('[ERROR] data/kb/chunks.json does not exist!')
  process.exit(1)
}

const rawChunks = fs.readFileSync(chunksPath, 'utf-8')
const chunks = JSON.parse(rawChunks)

console.log(`Checking knowledge base chunks (${chunks.length} entries)...`)

let hasErrors = false
const seenIds = new Set()
const uniqueHosts = new Set()

const manifestEntries = chunks.map(chunk => {
  const contentHash = crypto.createHash('sha256').update(chunk.content).digest('hex')
  if (chunk.checksum && chunk.checksum !== contentHash) {
    console.error(
      `[ERROR] Checksum mismatch in chunk ${chunk.id}. Stored: ${chunk.checksum}, calculated: ${contentHash}`
    )
    hasErrors = true
  }

  if (!chunk.id || !chunk.identifier || !chunk.title || !chunk.content) {
    console.error(`[ERROR] Chunk missing required fields: ${JSON.stringify(chunk)}`)
    hasErrors = true
  }

  if (seenIds.has(chunk.id)) {
    console.error(`[ERROR] Duplicate chunk ID: ${chunk.id}`)
    hasErrors = true
  }
  seenIds.add(chunk.id)

  if (chunk.sourceUrl) {
    try {
      uniqueHosts.add(new URL(chunk.sourceUrl).hostname)
    } catch {
      console.error(`[ERROR] Invalid sourceUrl on chunk ${chunk.id}: ${chunk.sourceUrl}`)
      hasErrors = true
    }
  }

  return {
    id: chunk.id,
    identifier: chunk.identifier,
    checksum: contentHash,
    charCount: chunk.content.length,
  }
})

const liveManifest = {
  version: '1.0.0',
  generatedAt: new Date().toISOString(),
  totalChunks: chunks.length,
  sourcesCount: uniqueHosts.size,
  chunks: manifestEntries,
}

const shouldUpdate = process.argv.includes('--update') || process.env.UPDATE_SNAPSHOTS === 'true'

if (shouldUpdate) {
  fs.writeFileSync(manifestPath, JSON.stringify(liveManifest, null, 2), 'utf-8')
  console.log(`Manifest written to ${manifestPath} (${manifestEntries.length} items validated).`)
} else {
  if (!fs.existsSync(manifestPath)) {
    console.error('[ERROR] data/kb/manifest.json does not exist!')
    hasErrors = true
  } else {
    const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
    if (existing.totalChunks !== chunks.length) {
      console.error(
        `[ERROR] Manifest chunk count mismatch: manifest has ${existing.totalChunks}, chunks.json has ${chunks.length}.`
      )
      hasErrors = true
    }

    const existingMap = new Map((existing.chunks ?? []).map(c => [c.id, c]))
    const liveMap = new Map(manifestEntries.map(c => [c.id, c]))

    for (const [id, liveEntry] of liveMap) {
      const prev = existingMap.get(id)
      if (!prev) {
        console.error(`[ERROR] Missing manifest entry for chunk: ${id}`)
        hasErrors = true
      } else if (
        prev.checksum !== liveEntry.checksum ||
        prev.identifier !== liveEntry.identifier ||
        prev.charCount !== liveEntry.charCount
      ) {
        console.error(`[ERROR] Manifest drift detected for chunk: ${id}`)
        hasErrors = true
      }
    }

    for (const id of existingMap.keys()) {
      if (!liveMap.has(id)) {
        console.error(`[ERROR] Unexpected manifest entry not in chunks.json: ${id}`)
        hasErrors = true
      }
    }
  }
  if (!hasErrors) {
    console.log(`Verified ${manifestEntries.length} knowledge base chunks (manifest in sync).`)
  }
}

if (hasErrors) {
  console.error('KB validation failed.')
  process.exit(1)
} else {
  console.log(
    shouldUpdate
      ? 'KB validation passed: All chunks valid and manifest updated.'
      : 'KB validation passed: All chunks and manifest verified.'
  )
}
