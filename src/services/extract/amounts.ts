import type { RuleBasedExtractionResult } from './ruleBasedExtract'

// Match labels separately from values so long whitespace runs are scanned once.
const LABELS = {
  taxDemand: /\b(?:tax|CGST[ \t]*\+[ \t]*SGST)\b/gi,
  interestDemand: /\binterest\b/gi,
  penaltyDemand: /\bpenalty\b/gi,
  otherDemand: /\b(?:other[ \t]+(?:demand|fees?)|late[ \t]+fee)\b/gi,
  totalStatedDemand: /\b(?:total|grand[ \t]+total)\b/gi,
}
type AmountKey = keyof typeof LABELS

function skipHoriz(text: string, start: number) {
  let index = start
  while (index < text.length && (text[index] === ' ' || text[index] === '\t')) index++
  return index
}

function consumeWord(text: string, index: number, pattern: RegExp) {
  const match = pattern.exec(text.slice(index))
  return match ? index + match[0].length : index
}

function afterQualifier(text: string, start: number, key: AmountKey): number | null {
  let index = skipHoriz(text, start)
  const rest = text.slice(index)
  if (key === 'taxDemand' && /^(?:period|already\s+paid|paid\b|deposited\b)\b/i.test(rest)) {
    return null
  }
  if (key === 'totalStatedDemand') {
    index = skipHoriz(text, consumeWord(text, index, /^stated\b/i))
  }
  if (key === 'interestDemand' || key === 'penaltyDemand') {
    const end = consumeWord(
      text,
      index,
      /^under[ \t]+sec(?:tion)?\.?[ \t]*\d{1,3}[a-z]?(?:\([0-9a-z]+\))*(?![a-z0-9])/i
    )
    if (end !== index) index = skipHoriz(text, end)
  }
  return skipHoriz(text, consumeWord(text, index, /^(?:demand|due|amount|payable)\b/i))
}

function readAmount(text: string, index: number) {
  const match =
    /^(?:nil\b|zero\b|(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3}|\d+)(?:\.\d{1,2})?)/i.exec(
      text.slice(index)
    )
  if (!match) return null
  const end = index + match[0].length
  const rest = text.slice(end)
  const followedByBadToken =
    /^[A-Za-z0-9]|^[.,]+[ \t]*(?:\d|[OoIl](?:[,\.]?\d|\b))|^,,|^\.\.|^[ \t]+(?:\d|[OoIl](?:[,\.]?\d|\b))/.test(
      rest
    )
  if (followedByBadToken || /^[ \t]*(?:%|per\s+cent\b|percent\b)/i.test(rest)) {
    return null
  }
  const value = /^(?:nil|zero)$/i.test(match[0]) ? 0 : Number.parseFloat(match[0].replace(/,/g, ''))
  return Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER / 100 ? { value, end } : null
}

function skipCurrencyPrefix(text: string, start: number) {
  let index = start
  const hasSymbol = text[index] === '₹'
  if (hasSymbol) index = skipHoriz(text, index + 1)
  const currencyEnd = consumeWord(text, index, /^(?:rs(?:\.|\b)|inr\b)/i)
  const hasCurrency = hasSymbol || currencyEnd !== index
  if (currencyEnd !== index) index = skipHoriz(text, currencyEnd)
  return { index, hasCurrency }
}

function valueAfterLabel(text: string, start: number, key: AmountKey) {
  let index = afterQualifier(text, start, key)
  if (index === null) return null
  const sep = text[index]
  const isPipe = sep === '|'
  const explicit = sep === ':' || sep === '=' || isPipe
  if (explicit) index = skipHoriz(text, index + 1)
  if (isPipe && (text[index] === '\n' || text[index] === '\r' || text[index] === '|')) {
    return null
  }
  const { index: amountStart, hasCurrency } = skipCurrencyPrefix(text, index)
  return { amount: readAmount(text, amountStart), explicit: explicit || hasCurrency }
}

function splitPipeRow(line: string, stripLeft = true, stripRight = true): string[] {
  const trimmed = line.trim()
  let inner = trimmed
  if (stripLeft && inner.startsWith('|')) inner = inner.slice(1)
  if (stripRight && inner.endsWith('|')) inner = inner.slice(0, -1)
  return inner.split('|').map(c => c.trim())
}

function matchHeaderKey(cell: string): AmountKey | null {
  for (const key of Object.keys(LABELS) as AmountKey[]) {
    const m = new RegExp(LABELS[key].source, 'i').exec(cell)
    if (m && m.index === 0) {
      const after = afterQualifier(cell, m[0].length, key)
      if (after !== null && after === cell.length) return key
    }
  }
  return null
}

function parseCellAmount(cell: string) {
  let index = 0
  if (cell[index] === '₹') index = skipHoriz(cell, index + 1)
  const currencyEnd = consumeWord(cell, index, /^(?:rs(?:\.|\b)|inr\b)/i)
  if (currencyEnd !== index) index = skipHoriz(cell, currencyEnd)
  const amount = readAmount(cell, index)
  return amount && amount.end === cell.length ? amount : null
}

function collectColumnarTables(text: string) {
  const byKey: Record<AmountKey, Array<{ value: number; phrase: string }>> = {
    taxDemand: [],
    interestDemand: [],
    penaltyDemand: [],
    otherDemand: [],
    totalStatedDemand: [],
  }
  const unreadableByKey: Partial<Record<AmountKey, string>> = {}
  const headerLines = new Set<number>()
  const lines = text.split(/\r?\n/)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (!line.includes('|')) continue
    const stripLeft = line.trimStart().startsWith('|')
    const stripRight = line.trimEnd().endsWith('|')
    const cells = splitPipeRow(line, stripLeft, stripRight)
    const mapped = cells.map(matchHeaderKey)
    if (mapped.filter(Boolean).length < 2) continue

    headerLines.add(i)
    let rowIdx = i + 1
    if (rowIdx < lines.length && /^[\s|:-]+$/.test(lines[rowIdx]!)) rowIdx++
    while (rowIdx < lines.length && lines[rowIdx]!.includes('|')) {
      const rowLine = lines[rowIdx]!
      const rowStripLeft = rowLine.trimStart().startsWith('|')
      const rowStripRight = rowLine.trimEnd().endsWith('|')
      const rawCells = splitPipeRow(rowLine, stripLeft, stripRight)
      const altCells =
        rowStripLeft !== stripLeft || rowStripRight !== stripRight
          ? splitPipeRow(rowLine, rowStripLeft, rowStripRight)
          : rawCells
      const rowCells = rawCells.length === mapped.length ? rawCells : altCells
      if (rowCells.length === mapped.length) {
        mapped.forEach((key, col) => {
          if (!key) return
          const cell = rowCells[col] ?? ''
          if (!cell || /^[-–—]+$|^n\/a$/i.test(cell)) return
          const parsed = parseCellAmount(cell)
          if (parsed) {
            byKey[key].push({ value: parsed.value, phrase: `${cells[col]}: ${cell}` })
          } else if (unreadableByKey[key] === undefined) {
            unreadableByKey[key] = `${cells[col]}: ${cell}`
          }
        })
      } else {
        mapped.forEach(key => {
          if (key && unreadableByKey[key] === undefined) {
            unreadableByKey[key] = rowLine.trim().slice(0, 256)
          }
        })
      }
      rowIdx++
    }
  }
  return { byKey, unreadableByKey, headerLines }
}

function lineNumberAt(text: string, index: number): number {
  let count = 0
  for (let i = 0; i < index; i++) if (text[i] === '\n') count++
  return count
}

function collectAmounts(
  text: string,
  key: AmountKey,
  columnar: ReturnType<typeof collectColumnarTables>
) {
  const found: Array<{ value: number; phrase: string }> = [...columnar.byKey[key]]
  let unreadable: string | undefined = columnar.unreadableByKey[key]
  for (const match of text.matchAll(LABELS[key])) {
    if (columnar.headerLines.has(lineNumberAt(text, match.index!))) continue
    const parsed = valueAfterLabel(text, match.index! + match[0].length, key)
    if (parsed?.amount) {
      found.push({
        value: parsed.amount.value,
        phrase: text.slice(match.index!, parsed.amount.end),
      })
    } else if (parsed?.explicit && unreadable === undefined) {
      unreadable = text.slice(match.index!, match.index! + 256).split(/\r?\n/, 1)[0]
    }
  }
  return { found, unreadable }
}

export function detectAmounts(text: string) {
  const sources: RuleBasedExtractionResult['sources'] = {}
  const columnar = collectColumnarTables(text)
  function read(key: AmountKey) {
    const { found, unreadable } = collectAmounts(text, key, columnar)
    const first = found[0]
    const certain =
      first && unreadable === undefined && found.every(item => item.value === first.value)
    sources[key] = {
      status: certain ? 'stated' : first || unreadable !== undefined ? 'uncertain' : 'absent',
      phrase: unreadable ?? first?.phrase.slice(0, 256) ?? '',
    }
    return certain ? first.value : null
  }
  return {
    sources,
    detectedTaxAmount: read('taxDemand'),
    detectedInterestAmount: read('interestDemand'),
    detectedPenaltyAmount: read('penaltyDemand'),
    detectedOtherAmount: read('otherDemand'),
    detectedTotalAmount: read('totalStatedDemand'),
  }
}
