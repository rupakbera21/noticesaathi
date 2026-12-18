'use client'

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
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
        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-primary)] transition-colors duration-150 hover:border-[var(--primary-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:text-[var(--accent)] dark:hover:border-[var(--accent)] dark:focus-visible:outline-[var(--accent)]"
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
  previewScrollRef: React.RefObject<HTMLDivElement | null>
  visibleItems: SampleCatalogueItem[]
  totalFiltered: number
  activeItem: SampleCatalogueItem | null
  mobilePreviewOpen: boolean
  confirmingReplace: boolean
  hasExistingInput: boolean
  onSelect: (item: SampleCatalogueItem) => void
  onLoadMore: () => void
  onBack: () => void
  onRequestReplace: (item: SampleCatalogueItem) => void
  onCancelReplace: () => void
  onConfirmReplace: (item: SampleCatalogueItem) => void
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
            scrollContainerRef={props.previewScrollRef}
            onBack={props.onBack}
            onRequestUse={() =>
              props.hasExistingInput
                ? props.onRequestReplace(activeItem)
                : props.onUseNotice(activeItem)
            }
            onConfirmReplace={() => props.onConfirmReplace(activeItem)}
            onCancelReplace={props.onCancelReplace}
          />
        )}
      </div>
    </div>
  )
}

function useMobilePaneFocus(
  mobilePreviewOpen: boolean,
  listRef: React.RefObject<HTMLDivElement | null>,
  previewScrollRef: React.RefObject<HTMLDivElement | null>,
  savedScrollTopRef: React.RefObject<number>,
  returnToRowRef: React.RefObject<string | null>
) {
  useLayoutEffect(() => {
    if (mobilePreviewOpen) {
      // Only the single-pane layout hides the list when a row is chosen.
      if (!listRef.current?.getClientRects().length) previewScrollRef.current?.focus()
      return
    }
    // Only Back requests a return to the row. Filtering keeps toolbar focus.
    const targetId = returnToRowRef.current
    if (!targetId) return
    returnToRowRef.current = null
    if (listRef.current) listRef.current.scrollTop = savedScrollTopRef.current
    listRef.current?.querySelector<HTMLElement>(`[data-sample-id="${targetId}"]`)?.focus()
  }, [mobilePreviewOpen, listRef, previewScrollRef, savedScrollTopRef, returnToRowRef])
}

function useWorkspaceFilters(catalogue: SampleCatalogueResponse) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<SampleCategoryId>('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [pending, setPending] = useState<{ id: string; version: symbol | undefined } | null>(null)

  const { filtered, activeItem, visibleItems } = useFilteredCatalogue(
    catalogue,
    query,
    category,
    selectedId,
    visibleCount
  )

  return {
    query,
    category,
    mobilePreviewOpen,
    setMobilePreviewOpen,
    visibleCount,
    setVisibleCount,
    pending,
    setPending,
    setSelectedId,
    filtered,
    activeItem,
    visibleItems,
    updateQuery: (next: string) => {
      setQuery(next)
      setVisibleCount(PAGE_SIZE)
      setMobilePreviewOpen(false)
      setPending(null)
    },
    updateCategory: (next: SampleCategoryId) => {
      setCategory(next)
      setVisibleCount(PAGE_SIZE)
      setMobilePreviewOpen(false)
      setPending(null)
    },
    resetFilters: () => {
      setQuery('')
      setCategory('ALL')
      setVisibleCount(PAGE_SIZE)
      setPending(null)
    },
  }
}

export function SampleLibraryWorkspace(props: {
  catalogue: SampleCatalogueResponse
  workVersion: symbol | undefined
  hasExistingInput: boolean
  onUseNotice: (item: SampleCatalogueItem) => void
}) {
  const { catalogue, hasExistingInput, workVersion, onUseNotice } = props
  const listRef = useRef<HTMLDivElement | null>(null)
  const previewScrollRef = useRef<HTMLDivElement | null>(null)
  const savedScrollTopRef = useRef(0)
  const returnToRowRef = useRef<string | null>(null)
  const ws = useWorkspaceFilters(catalogue)
  const confirmingReplace = Boolean(
    ws.activeItem &&
    ws.pending?.id === ws.activeItem.id &&
    ws.pending.version === workVersion &&
    hasExistingInput
  )
  useMobilePaneFocus(
    ws.mobilePreviewOpen,
    listRef,
    previewScrollRef,
    savedScrollTopRef,
    returnToRowRef
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SampleLibraryToolbar
        query={ws.query}
        category={ws.category}
        categories={catalogue.categories}
        filteredCount={ws.filtered.length}
        totalCount={catalogue.total}
        onQueryChange={ws.updateQuery}
        onCategoryChange={ws.updateCategory}
      />
      {ws.filtered.length === 0 ? (
        <LibraryEmptyState onClear={ws.resetFilters} />
      ) : (
        <LibrarySplitView
          listRef={listRef}
          previewScrollRef={previewScrollRef}
          visibleItems={ws.visibleItems}
          totalFiltered={ws.filtered.length}
          activeItem={ws.activeItem}
          mobilePreviewOpen={ws.mobilePreviewOpen}
          confirmingReplace={confirmingReplace}
          hasExistingInput={hasExistingInput}
          onSelect={item => {
            if (listRef.current) savedScrollTopRef.current = listRef.current.scrollTop
            ws.setSelectedId(item.id)
            ws.setPending(null)
            ws.setMobilePreviewOpen(true)
          }}
          onLoadMore={() => ws.setVisibleCount(c => c + PAGE_SIZE)}
          onBack={() => {
            returnToRowRef.current = ws.activeItem?.id ?? null
            ws.setMobilePreviewOpen(false)
            ws.setPending(null)
          }}
          onRequestReplace={item => ws.setPending({ id: item.id, version: workVersion })}
          onCancelReplace={() => ws.setPending(null)}
          onConfirmReplace={item => {
            if (!confirmingReplace || ws.activeItem?.id !== item.id) return
            ws.setPending(null)
            onUseNotice(item)
          }}
          onUseNotice={onUseNotice}
        />
      )}
    </div>
  )
}
