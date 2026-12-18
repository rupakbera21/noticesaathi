/** @jest-environment node */
import rawDataset from '../../evals/dataset/synthetic-notices.json'
import chunksData from '../../data/kb/chunks.json'
import { KbChunk } from '@/schemas/kb'
import { getSampleCatalogue, getSampleCatalogueTotal } from '@/features/samples/catalogue'
import { GET as getSamplesRoute } from '@/app/api/samples/route'
import { buildMask } from '@/features/privacy/mask'
import { AiOrchestrator } from '@/services/ai/orchestrator'

const kbChunks = chunksData as unknown as KbChunk[]
const orchestrator = new AiOrchestrator({ kbChunks })
const DEFAULT_CHOICES = { revealed: new Set<string>(), phrases: [] as string[] }

describe('Sample Notice Library catalogue projection & deterministic analysis', () => {
  it('exposes all 104 unique notices with exact rawText and reconciled category counts', () => {
    const catalogue = getSampleCatalogue()
    expect(getSampleCatalogueTotal()).toBe(104)
    expect(catalogue.total).toBe(104)
    expect(catalogue.items).toHaveLength(104)

    const ids = catalogue.items.map(i => i.id)
    expect(new Set(ids).size).toBe(104)

    const rawById = new Map(rawDataset.notices.map(n => [n.id, n.rawText]))
    for (const item of catalogue.items) {
      expect(item.rawText).toBe(rawById.get(item.id))
    }

    const catMap = Object.fromEntries(catalogue.categories.map(c => [c.id, c.count]))
    expect(catMap).toEqual({
      ALL: 104,
      ASMT_10: 21,
      DRC_01: 32,
      DRC_01A: 10,
      GSTR_3A: 16,
      REG_17: 10,
      RFD_08: 10,
      OTHER: 5,
    })
    const sum = Object.entries(catMap)
      .filter(([k]) => k !== 'ALL')
      .reduce((acc, [, v]) => acc + v, 0)
    expect(sum).toBe(104)
  })

  it('strips goldLabels, scenario tags, and evaluation answers from GET /api/samples', async () => {
    const res = await getSamplesRoute()
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).not.toContain('goldLabels')
    expect(text).not.toContain('shouldEscalateToCA')
    expect(text).not.toContain('below-threshold-499999')
    expect(text).not.toContain('above-threshold-500001')
    expect(text).not.toContain('conflicting-reply-deadlines')
    expect(text).not.toContain('invalid-calendar-date')

    const json = JSON.parse(text)
    for (const item of json.items) {
      expect(Object.keys(item).sort()).toEqual([
        'category',
        'categoryLabel',
        'id',
        'preview',
        'rawText',
        'title',
      ])
    }
  })

  it('runs all 104 catalogue samples through buildMask and deterministic rules analysis', async () => {
    const { items } = getSampleCatalogue()
    for (const item of items) {
      const masked = buildMask(item.rawText, DEFAULT_CHOICES).maskedText
      const result = await orchestrator.extractNoticeFacts(masked)
      expect(result.notice.noticeType).toBeTruthy()
    }
  })
})
