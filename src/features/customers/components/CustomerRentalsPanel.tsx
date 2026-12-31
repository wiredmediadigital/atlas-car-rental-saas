import { CalendarClock } from 'lucide-react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { CardBody, CardHeader, EmptyState, Skeleton } from '@/components/ui'
import { PaymentStatusBadge, RentalStatusBadge } from '@/features/rentals/components/RentalBadges'
import type { ComplianceOptions } from '@/lib/compliance/expiry'
import { formatDate } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'

import { CUSTOMER_RENTAL_LIMIT } from '../api'
import { useCustomerRentals } from '../queries'

export interface CustomerRentalsPanelProps {
  customerId: string
  compliance: ComplianceOptions
  locale: string
}

/**
 * Every contract this customer is the renter on.
 *
 * The account used to carry figures and no contracts: a count of rentals, a
 * balance, and two shortcuts to whichever booking happened to be out or next.
 * A cancelled reservation fell through all three, so a customer asking about
 * one left staff with nowhere to look it up but the Rentals list and a guess
 * at the dates.
 *
 * Cancelled bookings are shown with everything else and say so in their badge,
 * rather than being filtered out as though they had not been made.
 */
export function CustomerRentalsPanel({
  customerId,
  compliance,
  locale,
}: CustomerRentalsPanelProps) {
  const rentalsQuery = useCustomerRentals(customerId)
  const rentals = rentalsQuery.data ?? []
  const isCapped = rentals.length === CUSTOMER_RENTAL_LIMIT

  const day = (value: string) =>
    formatDate(new Date(value), { locale, timeZone: compliance.timeZone })

  return (
    <>
      <CardHeader
        title="Contracts"
        description={
          isCapped
            ? `The ${CUSTOMER_RENTAL_LIMIT} most recent. Older ones are in Rentals.`
            : 'Current rental obligations, with original charges identified where a customer credit applies.'
        }
      />

      <CardBody className="p-0">
        {rentalsQuery.isPending ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : rentals.length === 0 ? (
          <EmptyState
            size="sm"
            icon={CalendarClock}
            title="No contracts yet"
            description="Bookings made in this customer’s name will be listed here."
          />
        ) : (
          <ul className="divide-line divide-y">
            {rentals.map((rental) => (
              <li
                key={rental.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-3"
              >
                <Link
                  to={rentalDetailPath(rental.id)}
                  className="identifier text-[0.8125rem] hover:underline"
                >
                  {rental.reference}
                </Link>

                <RentalStatusBadge status={rental.status} />

                {/*
                  The lifecycle status and the payment status are different
                  questions -- "where is the car" and "has it been paid for" --
                  and a draft has no payment status worth stating.
                */}
                {rental.status !== 'draft' ? (
                  <PaymentStatusBadge status={rental.payment_status} />
                ) : null}

                <span className="text-ink-muted text-[0.8125rem]">
                  {day(rental.starts_at)} – {day(rental.ends_at)}
                </span>

                <span className="text-ink-subtle w-full text-[0.8125rem] sm:w-auto">
                  {rental.vehicle_make} {rental.vehicle_model}
                </span>

                {/*
                  RD-1, section 5.4. A DRAFT IS A QUOTATION, NOT AN
                  OBLIGATION, and this row used to call every figure a
                  "Current obligation" -- including a draft nobody has agreed
                  to. A quotation presented as money owed is a statement about
                  a customer that is not true, so a draft says what it is and
                  the payment state is shown beside the rest.
                */}
                <span className="ms-auto grid justify-items-end text-[0.8125rem]">
                  <span data-numeric="" className="text-ink font-medium whitespace-nowrap">
                    {rental.status === 'draft' ? 'Quoted' : 'Current obligation'}{' '}
                    {formatMoney(rental.adjusted_obligation_minor, rental.currency, { locale })}
                  </span>
                  {rental.adjusted_obligation_minor !== rental.total_minor ? (
                    <span data-numeric="" className="text-ink-subtle text-xs whitespace-nowrap">
                      Original charges{' '}
                      {formatMoney(rental.total_minor, rental.currency, { locale })}
                    </span>
                  ) : null}
                  {rental.status !== 'draft' && rental.balance_due_minor > 0 ? (
                    <span data-numeric="" className="text-ink-muted text-xs whitespace-nowrap">
                      Outstanding{' '}
                      {formatMoney(rental.balance_due_minor, rental.currency, { locale })}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </>
  )
}
