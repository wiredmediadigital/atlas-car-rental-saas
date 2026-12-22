import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

import { Button, Skeleton } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import type { ReportExpenseDimension, ReportExpenseRow } from '@/types/database'

import { shareOfTotal } from '../money'

const VIEWS: readonly { key: ReportExpenseDimension; label: string }[] = [
  { key: 'category', label: 'Category' },
  { key: 'allocation', label: 'Allocation' },
  { key: 'vendor', label: 'Supplier' },
]

export function ExpenseBreakdown({
  rows,
  dimension,
  period,
  locale,
  isLoading,
  activeKey,
  onDimension,
  onSelect,
  onClear,
}: {
  rows: readonly ReportExpenseRow[]
  dimension: ReportExpenseDimension
  period: string
  locale: string
  isLoading: boolean
  activeKey: string | null
  onDimension: (dimension: ReportExpenseDimension) => void
  onSelect: (row: ReportExpenseRow) => void
  onClear: () => void
}) {
  const [currency, setCurrency] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const currencies = useMemo(() => [...new Set(rows.map((row) => row.currency))].sort(), [rows])
  const shown = currency ? rows.filter((row) => row.currency === currency) : rows
  const groups = shown
  const totals = useMemo(
    () =>
      currencies.map((code) => ({
        currency: code,
        rows: rows.filter((row) => row.currency === code),
        gross: rows
          .filter((row) => row.currency === code)
          .reduce((sum, row) => sum + row.gross_minor, 0),
      })),
    [currencies, rows],
  )

  return (
    <section aria-labelledby="expense-breakdown-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="expense-breakdown-heading" className="text-ink text-base font-semibold">
          Expense breakdown
        </h2>
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={!collapsed}
          aria-controls="expense-breakdown-content"
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? 'Expand' : 'Collapse'} expense breakdown
          {collapsed ? (
            <ChevronDown aria-hidden="true" className="size-4" />
          ) : (
            <ChevronUp aria-hidden="true" className="size-4" />
          )}
        </Button>
      </div>
      <div id="expense-breakdown-content" className="space-y-4" hidden={collapsed}>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Break down expenses by">
          {VIEWS.map((view) => (
            <button
              key={view.key}
              type="button"
              role="tab"
              aria-selected={dimension === view.key}
              tabIndex={dimension === view.key ? 0 : -1}
              id={`expense-breakdown-tab-${view.key}`}
              aria-controls="expense-breakdown-panel"
              className="focus-visible:outline-brand-500 rounded-md px-2.5 py-1.5 text-sm focus-visible:outline-2 aria-selected:bg-surface-muted aria-selected:text-ink"
              onClick={() => onDimension(view.key)}
              onKeyDown={(event) => {
                const currentIndex = VIEWS.findIndex((item) => item.key === view.key)
                const nextIndex =
                  event.key === 'ArrowRight'
                    ? (currentIndex + 1) % VIEWS.length
                    : event.key === 'ArrowLeft'
                      ? (currentIndex - 1 + VIEWS.length) % VIEWS.length
                      : event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? VIEWS.length - 1
                          : -1
                if (nextIndex < 0) return
                event.preventDefault()
                const nextView = VIEWS[nextIndex]!
                const tabs =
                  event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                    '[role="tab"]',
                  )
                tabs?.[nextIndex]?.focus()
                onDimension(nextView.key)
              }}
            >
              {view.label}
            </button>
          ))}
        </div>
        <div
          id="expense-breakdown-panel"
          role="tabpanel"
          aria-labelledby={`expense-breakdown-tab-${dimension}`}
          tabIndex={0}
          className="space-y-4 focus-visible:outline-brand-500 focus-visible:outline-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-ink-subtle text-xs">{period}</p>
            {currencies.length > 1 ? (
              <label className="text-ink-subtle flex items-center gap-2 text-xs">
                Currency
                <select
                  aria-label="Breakdown currency"
                  className="border-line bg-surface rounded-md border px-2 py-1 text-ink"
                  value={currency}
                  onChange={(event) => setCurrency(event.target.value)}
                >
                  <option value="">All currencies separately</option>
                  {currencies.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          {isLoading ? (
            <ul className="space-y-2" aria-label="Loading expense breakdown">
              {Array.from({ length: 4 }, (_, i) => (
                <li key={i}>
                  <Skeleton className="h-4 w-full" />
                </li>
              ))}
            </ul>
          ) : groups.length === 0 ? (
            <p className="text-ink-subtle py-5 text-center text-sm">
              No recorded operating costs in this period.
            </p>
          ) : (
            <div className="space-y-4">
              {totals
                .filter((item) => !currency || item.currency === currency)
                .map((item) => (
                  <div key={item.currency}>
                    {(() => {
                      const ranked = [...item.rows].sort(
                        (a, b) =>
                          b.gross_minor - a.gross_minor ||
                          a.dimension_label.localeCompare(b.dimension_label),
                      )
                      const largest = ranked[0]?.gross_minor ?? 0
                      return (
                        <>
                          {currencies.length > 1 ? (
                            <h3 className="eyebrow mb-2">
                              {item.currency} · {formatMoney(item.gross, item.currency, { locale })}
                            </h3>
                          ) : (
                            <p className="mb-2 text-ink text-sm">
                              Total{' '}
                              <strong data-numeric="">
                                {formatMoney(item.gross, item.currency, { locale })}
                              </strong>
                            </p>
                          )}
                          <ol className="space-y-1.5">
                            {ranked.map((row, index) => {
                              const share = shareOfTotal(row.gross_minor, item.gross)
                              const key =
                                row.dimension_id ??
                                row.dimension_key ??
                                (dimension === 'vendor' ? '__no_supplier__' : '')
                              const selected = activeKey === key
                              return (
                                <li key={`${key}-${row.currency}`}>
                                  <button
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => onSelect(row)}
                                    className="group focus-visible:outline-brand-500 flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded px-1 py-1.5 text-start focus-visible:outline-2"
                                  >
                                    <span className="text-ink-subtle w-5 text-xs">
                                      {index + 1}.
                                    </span>
                                    <span className="min-w-24 flex-1 text-sm">
                                      {row.dimension_label}
                                      {row.dimension_archived ? ' (archived)' : ''}
                                    </span>
                                    <span
                                      className="bg-surface-inset h-1.5 min-w-12 flex-[2] overflow-hidden rounded-full"
                                      aria-hidden="true"
                                    >
                                      <span
                                        className="bg-brand-500 block h-full rounded-full"
                                        style={{
                                          width: `${largest ? Math.max((row.gross_minor / largest) * 100, 2) : 0}%`,
                                        }}
                                      />
                                    </span>
                                    <span data-numeric="" className="w-24 text-end text-sm">
                                      {formatMoney(row.gross_minor, row.currency, { locale })}
                                    </span>
                                    <span
                                      data-numeric=""
                                      className="text-ink-subtle w-10 text-end text-xs"
                                    >
                                      {share === null ? '—' : `${share.toFixed(0)}%`}
                                    </span>
                                  </button>
                                </li>
                              )
                            })}
                          </ol>
                        </>
                      )
                    })()}
                  </div>
                ))}
            </div>
          )}
          {activeKey ? (
            <Button variant="secondary" size="sm" onClick={onClear}>
              Clear breakdown filter
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  )
}
