import { Link } from 'react-router-dom'

import { Badge, Card, CardBody, CardHeader, Skeleton } from '@/components/ui'
import { formatDate } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { ComplianceOptions } from '@/lib/compliance/expiry'

import {
  useCustomerAccountBalance,
  useCustomerFinancialSummary,
  useCustomerRentals,
} from '../queries'

export interface CustomerOverviewSummaryProps {
  customerId: string
  compliance: ComplianceOptions
  locale: string
}

type RentalLike = {
  id: string
  reference: string
  status: string
  starts_at: string
  ends_at: string
  vehicle_make: string | null
  vehicle_model: string | null
}

/**
 * What a desk needs about this customer before it needs anything else.
 * RD-1, section 5.3.
 *
 * EVERY FIGURE HERE IS READ, NEVER COMPUTED. The money comes from
 * `customer_financial_summary` and `customer_account_balance`, which are the
 * same authoritative reads the Financials tab uses; the rentals come from the
 * same query the Rentals tab uses. This component owns no arithmetic beyond
 * picking which rental is the current one, and that is a date comparison
 * rather than a second ledger.
 *
 * CURRENCIES ARE NEVER ADDED TOGETHER. Both financial reads are already per
 * currency and they are rendered per currency, each labelled. An agency that
 * takes euro and sterling must never be shown one number that is neither.
 */
export function CustomerOverviewSummary({
  customerId,
  compliance,
  locale,
}: CustomerOverviewSummaryProps) {
  const financeQuery = useCustomerFinancialSummary(customerId)
  const balanceQuery = useCustomerAccountBalance(customerId)
  const rentalsQuery = useCustomerRentals(customerId)

  const finance = financeQuery.data ?? []
  const balances = balanceQuery.data ?? []
  const rentals = (rentalsQuery.data ?? []) as unknown as RentalLike[]

  const day = (iso: string) => formatDate(new Date(iso), { locale, timeZone: compliance.timeZone })

  /*
   * The one thing a desk asks first: is this person out in a car right now,
   * and if not, when are they due? `active` is the live hire; otherwise the
   * soonest confirmed reservation that has not started. A draft is neither --
   * section 5.4 is explicit that a quotation is not an obligation, and it is
   * not an appointment either.
   */
  const current = rentals.find((rental) => rental.status === 'active') ?? null
  const next =
    current === null
      ? (rentals
          .filter((rental) => rental.status === 'reserved')
          .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null)
      : null

  const historic = rentals.filter((rental) => rental.status !== 'draft').length
  const drafts = rentals.filter((rental) => rental.status === 'draft').length

  const isLoading = financeQuery.isPending || rentalsQuery.isPending

  return (
    <Card>
      <CardHeader
        title="At a glance"
        description="The figures a desk needs first. Every one is read from the same records the other tabs show."
      />
      <CardBody className="space-y-4">
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
        ) : (
          <>
            {/* ----------------------------------------- rental activity */}
            <div>
              <p className="eyebrow mb-1">Right now</p>
              {current ? (
                <p className="text-ink text-[0.875rem]">
                  <Link className="link" to={`/rentals/${current.id}`}>
                    {current.reference}
                  </Link>{' '}
                  is <strong>on hire</strong>
                  {current.vehicle_make
                    ? ` — ${current.vehicle_make} ${current.vehicle_model ?? ''}`.trimEnd()
                    : ''}
                  , due back {day(current.ends_at)}.
                </p>
              ) : next ? (
                <p className="text-ink text-[0.875rem]">
                  Next reservation{' '}
                  <Link className="link" to={`/rentals/${next.id}`}>
                    {next.reference}
                  </Link>{' '}
                  collects {day(next.starts_at)}.
                </p>
              ) : (
                <p className="text-ink-subtle text-[0.875rem]">
                  No current hire and no confirmed reservation.
                </p>
              )}

              <p className="text-ink-subtle mt-1 text-[0.75rem]">
                {historic === 0
                  ? 'No contracts yet.'
                  : `${historic} contract${historic === 1 ? '' : 's'} in total.`}
                {drafts > 0 ? (
                  <>
                    {' '}
                    <Badge tone="neutral">
                      {drafts} draft quotation{drafts === 1 ? '' : 's'}
                    </Badge>{' '}
                    <span>not counted as contracts.</span>
                  </>
                ) : null}
              </p>
            </div>

            {/* ----------------------------------------- money, per currency */}
            {finance.length === 0 && balances.length === 0 ? (
              <p className="text-ink-subtle text-[0.8125rem]">
                No money has moved for this customer.
              </p>
            ) : (
              <div className="space-y-3">
                {finance.map((row) => (
                  <div key={`finance-${row.currency}`}>
                    <p className="eyebrow mb-1">{row.currency}</p>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                      <Figure
                        label="Outstanding"
                        value={formatMoney(row.outstanding_minor, row.currency, { locale })}
                        emphasise={row.outstanding_minor > 0}
                      />
                      <Figure
                        label="Deposits held"
                        value={formatMoney(row.deposits_held_minor, row.currency, { locale })}
                      />
                      <Figure
                        label="On account"
                        value={formatMoney(
                          balances.find((balance) => balance.currency === row.currency)
                            ?.on_account_minor ?? 0,
                          row.currency,
                          { locale },
                        )}
                      />
                    </dl>
                    {row.to_refund_minor > 0 ? (
                      <p className="text-ink-muted mt-1 text-[0.75rem]">
                        {formatMoney(row.to_refund_minor, row.currency, { locale })} taken against a
                        cancelled booking is still held.
                      </p>
                    ) : null}
                  </div>
                ))}

                {/*
                  Money on account in a currency this customer has no contracts
                  in would otherwise be invisible. It is still their money.
                */}
                {balances
                  .filter((balance) => !finance.some((row) => row.currency === balance.currency))
                  .map((balance) => (
                    <div key={`balance-${balance.currency}`}>
                      <p className="eyebrow mb-1">{balance.currency}</p>
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                        <Figure
                          label="On account"
                          value={formatMoney(balance.on_account_minor, balance.currency, {
                            locale,
                          })}
                        />
                      </dl>
                    </div>
                  ))}
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>
  )
}

function Figure({
  label,
  value,
  emphasise = false,
}: {
  label: string
  value: string
  emphasise?: boolean
}) {
  return (
    <div>
      <dt className="text-ink-subtle text-[0.75rem]">{label}</dt>
      <dd
        data-numeric=""
        className={
          emphasise ? 'text-ink text-[0.875rem] font-semibold' : 'text-ink text-[0.875rem]'
        }
      >
        {value}
      </dd>
    </div>
  )
}
