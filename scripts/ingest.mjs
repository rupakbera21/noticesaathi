import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { refreshSources, REFRESH_INTERVAL_MS } from './olostep-sources.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const asmt10Catalog = JSON.parse(
  fs.readFileSync(path.join(root, 'src/features/official-sources/catalog.json'), 'utf-8')
)
const extraCatalogs = JSON.parse(
  fs.readFileSync(path.join(root, 'src/features/official-sources/catalogs.json'), 'utf-8')
)
const allCatalogs = { asmt10: asmt10Catalog, ...extraCatalogs }

const noticeArg = process.argv.find(a => a.startsWith('--notice='))
const requestedKeys = noticeArg
  ? noticeArg
      .slice('--notice='.length)
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
  : ['asmt10']

if (!process.argv.includes('--refresh') || process.argv.includes('--dry-run')) {
  console.log('Public-source dry run. No credits used.')
  for (const key of requestedKeys) {
    const catalog = allCatalogs[key]
    if (!catalog) continue
    console.log(`[${key}]`)
    for (const source of catalog) console.log(' ', source.url)
  }
} else {
  const key = process.env.OLOSTEP_API_KEY?.trim()
  if (!key || /^(stub|your[_-])/i.test(key)) {
    console.error('Set OLOSTEP_API_KEY in your local environment before refreshing.')
    process.exitCode = 1
  } else {
    const sharedCache = new Map()
    for (const noticeKey of requestedKeys) {
      const catalog = allCatalogs[noticeKey]
      if (!catalog) {
        console.error(`Unknown notice key: ${noticeKey}`)
        process.exitCode = 1
        continue
      }
      await refreshWithCooldown(noticeKey, catalog, key, sharedCache)
    }
  }
}

async function refreshWithCooldown(noticeKey, catalog, key, sharedCache) {
  const output = path.join(root, `public/${noticeKey}-sources.json`)
  const lock = output + '.refresh-lock'
  let handle
  try {
    handle = fs.openSync(lock, 'wx')
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    console.error(`[${noticeKey}] Another source refresh is running. No requests were made.`)
    process.exitCode = 1
    return
  }
  try {
    if (fs.existsSync(output)) {
      const previous = JSON.parse(fs.readFileSync(output, 'utf-8'))
      if (Date.now() - Date.parse(previous.checkedAt ?? '') < REFRESH_INTERVAL_MS) {
        console.log(
          `[${noticeKey}] Using saved results. Another refresh is available one hour after the last check.`
        )
        return
      }
    }
    const snapshot = await refreshSources(catalog, key, fetch, sharedCache)
    const pending = output + '.tmp'
    fs.writeFileSync(pending, JSON.stringify(snapshot, null, 2) + '\n')
    fs.renameSync(pending, output)
    for (const [id, result] of Object.entries(snapshot.sources)) {
      console.log(
        `[${noticeKey}] ${id}: ${result.status}${result.httpStatus ? ' (HTTP ' + result.httpStatus + ')' : ''}`
      )
    }
    const matched = Object.values(snapshot.sources).filter(result => result.status === 'matched')
    console.log(
      `[${noticeKey}] ${matched.length} passages matched; at most ${catalog.length} requests. No notice was sent.`
    )
    if (!matched.length) process.exitCode = 1
  } finally {
    fs.closeSync(handle)
    fs.unlinkSync(lock)
  }
}
