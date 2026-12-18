'use client'

import React from 'react'
import type { SampleCatalogueItem, SampleCategoryCount, SampleCategoryId } from './types'

interface SampleLibraryToolbarProps {
  query: string
  category: SampleCategoryId
  categories: SampleCategoryCount[]
  filteredCount: number
  totalCount: number
  onQueryChange: (next: string) => void
  onCategoryChange: (next: SampleCategoryId) => void
}

export function SampleLibraryToolbar({
  query,
  category,
  categories,
  filteredCount,
  totalCount,
  onQueryChange,
  onCategoryChange,
}: SampleLibraryToolbarProps) {
  return (
    <div className="space-y-2.5 border-b border-[var(--border-subtle)] bg-[var(--canvas)] px-4 py-3 sm:px-6">
      <div className="relative">
        <label htmlFor="sample-library-search" className="sr-only">
          Search by notice type, section or keyword
        </label>
        <input
          id="sample-library-search"
          type="search"
          value={query}
          onChange={e => onQueryChange(e.target.value)}
          placeholder="Search by notice type, section or keyword"
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--primary-action)] focus:outline-none focus:ring-2 focus:ring-[var(--primary-action)]/20"
          data-testid="sample-library-search"
        />
      </div>

      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Filter notices by type"
      >
        {categories.map(cat => {
          const active = category === cat.id
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.id)}
              aria-pressed={active}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)] ${
                active
                  ? 'border-[var(--primary-action)] bg-[var(--color-primary-subtle)] text-[var(--color-primary-text)] dark:border-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-raised)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
              data-testid={`sample-filter-${cat.id}`}
            >
              {cat.label} ({cat.count})
            </button>
          )
        })}
      </div>

      <p
        className="text-xs font-medium text-[var(--text-secondary)]"
        aria-live="polite"
        data-testid="sample-library-count"
      >
        Showing {filteredCount} of {totalCount} notices
      </p>
    </div>
  )
}

interface SampleLibraryListProps {
  listRef: React.RefObject<HTMLDivElement | null>
  visibleItems: SampleCatalogueItem[]
  totalFiltered: number
  activeId: string | null
  mobilePreviewOpen: boolean
  onSelect: (item: SampleCatalogueItem) => void
  onLoadMore: () => void
}

export function SampleLibraryList({
  listRef,
  visibleItems,
  totalFiltered,
  activeId,
  mobilePreviewOpen,
  onSelect,
  onLoadMore,
}: SampleLibraryListProps) {
  return (
    <div
      ref={listRef}
      className={`min-h-0 overflow-y-auto border-r border-[var(--border-subtle)] p-3 lg:col-span-5 ${
        mobilePreviewOpen ? 'hidden lg:block' : 'block'
      }`}
      data-testid="sample-library-list"
    >
      <div className="space-y-2">
        {visibleItems.map(item => {
          const isSelected = activeId === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item)}
              className={`group flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:focus-visible:outline-[var(--accent)] ${
                isSelected
                  ? 'border-[var(--primary-action)] bg-[var(--color-primary-subtle)] dark:border-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-raised)] hover:border-[var(--border-strong)]'
              }`}
              data-sample-id={item.id}
              data-testid="sample-library-item"
            >
              <div className="min-w-0 flex-1">
                <span className="inline-block rounded border border-[var(--border-subtle)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-primary)] dark:text-[var(--accent)]">
                  {item.categoryLabel}
                </span>
                <p className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
                  {item.title}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-[var(--text-secondary)]">
                  {item.preview}
                </p>
              </div>
              <span
                aria-hidden="true"
                className="mt-1 shrink-0 text-xs font-semibold text-[var(--text-secondary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--color-primary)] dark:group-hover:text-[var(--accent)]"
              >
                →
              </span>
            </button>
          )
        })}
      </div>
      {visibleItems.length < totalFiltered && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={onLoadMore}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-primary)] transition-colors duration-150 hover:border-[var(--primary-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary-action)] dark:text-[var(--accent)] dark:hover:border-[var(--accent)] dark:focus-visible:outline-[var(--accent)]"
            data-testid="sample-library-load-more"
          >
            Show more ({totalFiltered - visibleItems.length} remaining)
          </button>
        </div>
      )}
    </div>
  )
}
