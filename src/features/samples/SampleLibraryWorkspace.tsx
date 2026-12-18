'use client'

import React, { useMemo, useRef, useState } from 'react'
import { SampleLibraryList, SampleLibraryToolbar } from './SampleLibraryList'
import { SampleNoticePreview } from './SampleNoticePreview'
import type { SampleCatalogueItem, SampleCatalogueResponse, SampleCategoryId } from './types'

const PAGE_SIZE = 24

function LibraryEmptyState({ onClear }: { onClear: () => void }) {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
      data-testid="sample-library-empty"
    >
      <p className="max-w-md text-sm text-[var(--text-secondary)]">
        No matching notices found. Try another keyword or clear your filters.
      </p>
      <button
        type="button"
        onClick={onClear}
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-primary)] transition-colors duration-150 hover:border-[var(--primary-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)]"
        data-testid="sample-library-clear-filters"
      >
        Clear filters
      </button>
    </div>
  )
}

function useFilteredCatalogue(
  catalogue: SampleCatalogueResponse,
  query: string,
  category: SampleCategoryId,
  selectedId: string | null,
  visibleCount: number
) {
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return catalogue.items.filter(item => {
      if (category !== 'ALL' && item.category !== category) return false
      if (!needle) return true
      return (
        item.title.toLowerCase().includes(needle) ||
        item.categoryLabel.toLowerCase().includes(needle) ||
        item.preview.toLowerCase().includes(needle) ||
        item.rawText.toLowerCase().includes(needle)
      )
    })
  }, [catalogue, category, query])

  const activeItem = useMemo(
    () =>
      filtered.length ? (filtered.find(i => i.id === selectedId) ?? filtered[0] ?? null) : null,
    [filtered, selectedId]
  )
  const visibleItems = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])
  return { filtered, activeItem, visibleItems }
}

function LibrarySplitView(props: {
  listRef: React.RefObject<HTMLDivElement | null>
  visibleItems: SampleCatalogueItem[]
  totalFiltered: number
  activeItem: SampleCatalogueItem | null
  mobilePreviewOpen: boolean
  confirmingReplace: boolean
  hasExistingInput: boolean
  onSelect: (item: SampleCatalogueItem) => void
  onLoadMore: () => void
  onBack: () => void
  onRequestReplace: () => void
  onCancelReplace: () => void
  onUseNotice: (item: SampleCatalogueItem) => void
}) {
  const { activeItem, mobilePreviewOpen } = props
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
      <SampleLibraryList
        listRef={props.listRef}
        visibleItems={props.visibleItems}
        totalFiltered={props.totalFiltered}
        activeId={activeItem?.id ?? null}
        mobilePreviewOpen={mobilePreviewOpen}
        onSelect={props.onSelect}
        onLoadMore={props.onLoadMore}
      />
      <div
        className={`min-h-0 lg:col-span-7 ${mobilePreviewOpen ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'}`}
      >
        {activeItem && (
          <SampleNoticePreview
            item={activeItem}
            confirmingReplace={props.confirmingReplace}
            onBack={props.onBack}
            onRequestUse={() =>
              props.hasExistingInput ? props.onRequestReplace() : props.onUseNotice(activeItem)
            }
            onConfirmReplace={() => props.onUseNotice(activeItem)}
            onCancelReplace={props.onCancelReplace}
          />
        )}
      </div>
    </div>
  )
}

export function SampleLibraryWorkspace(props: {
  catalogue: SampleCatalogueResponse
  hasExistingInput: boolean
  onUseNotice: (item: SampleCatalogueItem) => void
}) {
  const { catalogue, hasExistingInput, onUseNotice } = props
  const listRef = useRef<HTMLDivElement | null>(null)
  const savedScrollTop = useRef(0)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<SampleCategoryId>('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [confirmingReplace, setConfirmingReplace] = useState(false)

  const { filtered, activeItem, visibleItems } = useFilteredCatalogue(
    catalogue,
    query,
    category,
    selectedId,
    visibleCount
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SampleLibraryToolbar
        query={query}
        category={category}
        categories={catalogue.categories}
        filteredCount={filtered.length}
        totalCount={catalogue.total}
        onQueryChange={next => {
          setQuery(next)
          setVisibleCount(PAGE_SIZE)
          setMobilePreviewOpen(false)
        }}
        onCategoryChange={next => {
          setCategory(next)
          setVisibleCount(PAGE_SIZE)
          setMobilePreviewOpen(false)
        }}
      />
      {filtered.length === 0 ? (
        <LibraryEmptyState
          onClear={() => {
            setQuery('')
            setCategory('ALL')
            setVisibleCount(PAGE_SIZE)
          }}
        />
      ) : (
        <LibrarySplitView
          listRef={listRef}
          visibleItems={visibleItems}
          totalFiltered={filtered.length}
          activeItem={activeItem}
          mobilePreviewOpen={mobilePreviewOpen}
          confirmingReplace={confirmingReplace}
          hasExistingInput={hasExistingInput}
          onSelect={item => {
            if (listRef.current) savedScrollTop.current = listRef.current.scrollTop
            setSelectedId(item.id)
            setConfirmingReplace(false)
            setMobilePreviewOpen(true)
          }}
          onLoadMore={() => setVisibleCount(c => c + PAGE_SIZE)}
          onBack={() => {
            setMobilePreviewOpen(false)
            setConfirmingReplace(false)
            requestAnimationFrame(() => {
              if (listRef.current) listRef.current.scrollTop = savedScrollTop.current
            })
          }}
          onRequestReplace={() => setConfirmingReplace(true)}
          onCancelReplace={() => setConfirmingReplace(false)}
          onUseNotice={onUseNotice}
        />
      )}
    </div>
  )
}
