import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

import { ErrorState } from '@/components/feedback/ErrorState'
import { PageHeader } from '@/components/ui'
import { MoneySummaryCards } from '@/features/payments/components/MoneySummaryCards'
import { MONEY_TAB_PARAM } from '@/features/payments/money-filters'
import { useMoneySummary } from '@/features/payments/queries'
import { useOrganization } from '@/features/workspace/workspace-context'
import { cn } from '@/lib/utils/cn'

import { AllocationLedgerTab } from './AllocationLedgerTab'
import { OutstandingTab } from './OutstandingTab'
import { PaymentLedgerTab } from './PaymentLedgerTab'

/**
 * The agency's money, in one place.
 *
 * Three questions, in the order somebody asks them: what came in, where it
 * was assigned, and what is still owed. Each is a projection of records that
 * already exist — `payments`, `payment_allocations` and `rentals` — so
 * nothing on this page is a second set of books. A figure here that
 * disagreed with the booking it came from would be a bug in a view, not a
 * reconciliation problem for an accountant to chase.
 *
 * THE SUMMARY ABOVE THE TABS IS THE AGENCY'S, THE TABLES ARE A PAGE OF IT.
 * `money_summary` totals the ledgers in the database, one row per currency;
 * nothing here adds up the rows on screen, and nothing adds two currencies
 * together. Each card is also the way into the list it summarises, so the
 * figure and the rows behind it are never more than a click apart.
 *
 * The tab and the filters live in the URL, so "what is still owed" and
 * "everything still to assign" are links somebody can send.
 */

const TABS = [
  ['received', 'Payments'],
  ['assigned', 'Allocations'],
  ['owing', 'Outstanding'],
] as const

type Tab = (typeof TABS)[number][0]

function isTab(value: string | null): value is Tab {
  return TABS.some(([tab]) => tab === value)
}

export function PaymentsPage() {
  const organization = useOrganization()
  const [params, setParams] = useSearchParams()
  const requested = params.get(MONEY_TAB_PARAM)
  const tab: Tab = isTab(requested) ? requested : 'received'

  const summary = useMoneySummary()

  /*
   * Moving between tabs starts from a clean query string. The three tabs share
   * parameter names — `q`, `page` — and carrying one tab's search into
   * another's list would silently filter a view the person did not filter.
   */
  const show = useCallback(
    (next: Tab, filters: Readonly<Record<string, string>> = {}) => {
      const query = new URLSearchParams({ [MONEY_TAB_PARAM]: next, ...filters })
      setParams(query, { replace: true })
    },
    [setParams],
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Money"
        eyebrow="Finance"
        description="What the agency has been paid, where it was assigned, and what is still owed."
      />

      {summary.isError ? (
        <ErrorState
          title="The agency totals could not be loaded"
          error={summary.error}
          onRetry={() => void summary.refetch()}
        />
      ) : (
        <MoneySummaryCards
          rows={summary.data ?? []}
          locale={organization.locale}
          isLoading={summary.isPending}
          onShowAssignable={(currency) => show('received', { status: 'outstanding', currency })}
          onShowOutstanding={(currency) => show('owing', { currency })}
          onShowAllocations={(currency) => show('assigned', { show: 'standing', currency })}
        />
      )}

      <div className="border-line flex items-center gap-1 border-b" role="tablist">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={cn(
              '-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === value
                ? 'border-brand-700 text-ink'
                : 'text-ink-subtle hover:text-ink border-transparent',
            )}
            onClick={() => show(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'received' ? <PaymentLedgerTab /> : null}
      {tab === 'assigned' ? <AllocationLedgerTab /> : null}
      {tab === 'owing' ? <OutstandingTab /> : null}
    </div>
  )
}
