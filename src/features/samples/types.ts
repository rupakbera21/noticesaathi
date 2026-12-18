export type SampleCategoryId =
  'ALL' | 'ASMT_10' | 'DRC_01' | 'DRC_01A' | 'GSTR_3A' | 'REG_17' | 'RFD_08' | 'OTHER'

export type SampleNoticeCategory = Exclude<SampleCategoryId, 'ALL'>

export interface SampleCatalogueItem {
  id: string
  category: SampleNoticeCategory
  categoryLabel: string
  title: string
  preview: string
  rawText: string
}

export interface SampleCategoryCount {
  id: SampleCategoryId
  label: string
  count: number
}

export interface SampleCatalogueResponse {
  total: number
  categories: SampleCategoryCount[]
  items: SampleCatalogueItem[]
}
