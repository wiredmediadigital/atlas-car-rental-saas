import { useSearchParams } from 'react-router-dom'

import { PageHeader } from '@/components/ui'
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
 * The tab lives in the URL so a link to "what is still owed" is a link
 * somebody can send.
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
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const tab: Tab = isTab(requested) ? requested : 'received'

  return (
    <div className="space-y-4">
      <PageHeader
        title="Money"
        description="What the agency has been paid, where it was assigned, and what is still owed."
      />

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
            onClick={() =>
              setParams(
                (next) => {
                  next.set('tab', value)
                  return next
                },
                { replace: true },
              )
            }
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
