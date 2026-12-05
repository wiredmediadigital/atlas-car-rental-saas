import { Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Badge, Button, Input, Select } from '@/components/ui'

import type {
  InvoiceKindFilter,
  InvoiceLedgerFilters,
  InvoiceSettlementFilter,
  InvoiceStatusFilter,
} from '../ledger'

export interface InvoiceToolbarProps {
  filters: InvoiceLedgerFilters
  onChange: (patch: Partial<InvoiceLedgerFilters>) => void
  activeFilterCount: number
  onClearAll: () => void
}

const KIND_OPTIONS: { value: InvoiceKindFilter; label: string }[] = [
  { value: 'all', label: 'Invoices and credit notes' },
  { value: 'invoice', label: 'Invoices' },
  { value: 'credit_note', label: 'Credit notes' },
]

const STATUS_OPTIONS: { value: InvoiceStatusFilter; label: string }[] = [
  { value: 'all', label: 'Any document status' },
  { value: 'draft', label: 'Draft' },
  { value: 'issued', label: 'Issued' },
  { value: 'void', label: 'Voided' },
]

/*
 * `not_applicable` is deliberately absent. It means "a credit note, a draft or
 * a voided document", which the two filters above already express properly —
 * offering it a third time would let somebody build a view whose name does not
 * describe what is in it.
 */
const SETTLEMENT_OPTIONS: { value: InvoiceSettlementFilter; label: string }[] = [
  { value: 'all', label: 'Any settlement' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'part_paid', label: 'Part paid' },
  { value: 'paid', label: 'Paid' },
  { value: 'not_collectible', label: 'Fully credited — not collectible' },
]

/**
 * Search, filters and date range for the document list.
 *
 * Search is debounced rather than submitted: an accountant checking whether a
 * number exists types it and expects the answer, and a Return key between the
 * two is a step nobody needs. The filters themselves collapse behind a button
 * on a narrow screen so the search field keeps the width it needs.
 */
export function InvoiceToolbar({
  filters,
  onChange,
  activeFilterCount,
  onClearAll,
}: InvoiceToolbarProps) {
  const [searchDraft, setSearchDraft] = useState(filters.search)
  const [lastApplied, setLastApplied] = useState(filters.search)
  const [showFilters, setShowFilters] = useState(false)

  // When the parent changes the term itself — "Clear all", or a back
  // navigation restoring an earlier URL — the field follows. Adjusted during
  // render, which is React's documented way to derive state from a prop.
  if (filters.search !== lastApplied) {
    setLastApplied(filters.search)
    setSearchDraft(filters.search)
  }

  useEffect(() => {
    if (searchDraft === filters.search) return
    const timer = setTimeout(() => onChange({ search: searchDraft }), 250)
    return () => clearTimeout(timer)
  }, [searchDraft, filters.search, onChange])

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search
            className="text-ink-subtle pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Search document number, customer or rental"
            aria-label="Search invoices and credit notes"
            className="ps-9"
          />
        </div>

        <Button
          variant={showFilters || activeFilterCount > 0 ? 'secondary' : 'ghost'}
          leadingIcon={<SlidersHorizontal />}
          onClick={() => setShowFilters((open) => !open)}
          aria-expanded={showFilters}
          aria-controls="invoice-filters"
        >
          Filters
          {activeFilterCount > 0 ? (
            <Badge tone="brand" className="ms-1">
              {activeFilterCount}
            </Badge>
          ) : null}
        </Button>
      </div>

      {showFilters ? (
        <div
          id="invoice-filters"
          className="border-line bg-surface grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Document type</span>
            <Select
              value={filters.kind}
              onChange={(event) => onChange({ kind: event.target.value as InvoiceKindFilter })}
              options={KIND_OPTIONS}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Document status</span>
            <Select
              value={filters.status}
              onChange={(event) => onChange({ status: event.target.value as InvoiceStatusFilter })}
              options={STATUS_OPTIONS}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Settlement</span>
            <Select
              value={filters.settlement}
              onChange={(event) =>
                onChange({ settlement: event.target.value as InvoiceSettlementFilter })
              }
              options={SETTLEMENT_OPTIONS}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Issued from</span>
            <Input
              type="date"
              value={filters.issuedFrom}
              onChange={(event) => onChange({ issuedFrom: event.target.value })}
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-ink block text-[0.8125rem] font-medium">Issued to</span>
            <Input
              type="date"
              value={filters.issuedTo}
              onChange={(event) => onChange({ issuedTo: event.target.value })}
            />
          </label>

          {activeFilterCount > 0 ? (
            <div className="flex justify-end sm:col-span-2 lg:col-span-5">
              <Button variant="ghost" size="sm" leadingIcon={<X />} onClick={onClearAll}>
                Clear all filters
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
