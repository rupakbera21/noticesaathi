import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { refreshSources, REFRESH_INTERVAL_MS } from './olostep-sources.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const catalog = JSON.parse(
  fs.readFileSync(path.join(root, 'src/features/official-sources/catalog.json'), 'utf-8')
)
const output = path.join(root, 'public/asmt10-sources.json')

if (!process.argv.includes('--refresh') || process.argv.includes('--dry-run')) {
  console.log('ASMT-10 public-source dry run. No credits used.')
  for (const source of catalog) console.log(source.url)
} else {
  const key = process.env.OLOSTEP_API_KEY?.trim()
  if (!key || /^(stub|your[_-])/i.test(key)) {
    console.error('Set OLOSTEP_API_KEY in your local environment before refreshing.')
    process.exitCode = 1
  } else {
    await refreshWithCooldown(key)
  }
}

async function refreshWithCooldown(key) {
  const lock = output + '.refresh-lock'
  let handle
  try {
    handle = fs.openSync(lock, 'wx')
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    console.error('Another source refresh is running. No requests were made.')
    process.exitCode = 1
    return
  }
  try {
    const previous = JSON.parse(fs.readFileSync(output, 'utf-8'))
    if (Date.now() - Date.parse(previous.checkedAt ?? '') < REFRESH_INTERVAL_MS) {
      console.log(
        'Using saved results. Another refresh is available one hour after the last check.'
      )
      return
    }
    const snapshot = await refreshSources(catalog, key)
    const pending = output + '.tmp'
    fs.writeFileSync(pending, JSON.stringify(snapshot, null, 2) + '\n')
    fs.renameSync(pending, output)
    for (const [id, result] of Object.entries(snapshot.sources)) {
      console.log(
        `${id}: ${result.status}${result.httpStatus ? ' (HTTP ' + result.httpStatus + ')' : ''}`
      )
    }
    const matched = Object.values(snapshot.sources).filter(result => result.status === 'matched')
    console.log(
      `${matched.length} passages matched; at most 3 standard requests. No notice was sent.`
    )
    if (!matched.length) process.exitCode = 1
  } finally {
    fs.closeSync(handle)
    fs.unlinkSync(lock)
  }
}
