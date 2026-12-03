import asmt10Catalog from './catalog.json'
import extraCatalogs from './catalogs.json'

export type OfficialSourceKey = 'asmt10' | 'drc01' | 'gstr3a' | 'drc01a'

export interface OfficialSourceEntry {
  id: string
  title: string
  kind: string
  url: string
  summary: string
}

export interface OfficialSourceConfig {
  key: OfficialSourceKey
  summaryTitle: string
  snapshotPath: string
  bannerTitle: string
  bannerDetail: string
  footnotePrefix?: string
  footnoteLinkLabel?: string
  footnoteLinkUrl?: string
  footnoteSuffix?: string
  sources: OfficialSourceEntry[]
}

export const OFFICIAL_SOURCE_CONFIGS: Record<OfficialSourceKey, OfficialSourceConfig> = {
  asmt10: {
    key: 'asmt10',
    summaryTitle: 'Verify ASMT-10 against official GST sources',
    snapshotPath: '/asmt10-sources.json',
    bannerTitle: 'Check before relying on a reply deadline',
    bannerDetail: 'Confirm the applicable rule and date of service on the GST Portal or with a CA.',
    footnotePrefix: 'For the rule text as originally notified, see ',
    footnoteLinkLabel: 'Notification 10/2017, Rule 99',
    footnoteLinkUrl:
      'https://zotax.nic.in/files/gst/CGST%20RULES%20NOTIFICATION/10%20of%20CGST.pdf#page=49',
    footnoteSuffix: '. The undated webpage is not the notification.',
    sources: asmt10Catalog,
  },
  drc01: {
    key: 'drc01',
    summaryTitle: 'Verify DRC-01 against official GST sources',
    snapshotPath: '/drc01-sources.json',
    bannerTitle: 'Check statutory grounds and reply deadline',
    bannerDetail:
      'Confirm whether Section 73 (non-fraud) or Section 74 (fraud/wilful misstatement) applies and verify the reply date on the GST Portal or with a CA.',
    sources: extraCatalogs.drc01,
  },
  gstr3a: {
    key: 'gstr3a',
    summaryTitle: 'Verify GSTR-3A against official GST sources',
    snapshotPath: '/gstr3a-sources.json',
    bannerTitle: 'Check filing window before best-judgment assessment',
    bannerDetail:
      'Section 46 mentions 15 days to furnish a pending return before best-judgment assessment under Section 62. Verify the service date and pending return on the GST Portal.',
    sources: extraCatalogs.gstr3a,
  },
  drc01a: {
    key: 'drc01a',
    summaryTitle: 'Verify DRC-01A against official GST sources',
    snapshotPath: '/drc01a-sources.json',
    bannerTitle: 'Check pre-SCN consultation before Part B submission',
    bannerDetail:
      'DRC-01A is a pre-show-cause intimation under Rule 142(1A). Confirm the officer’s Part A calculation and response date on the GST Portal or with a CA.',
    sources: extraCatalogs.drc01a,
  },
}
