import { CalendarClock, Search, SearchX } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Button, CardBody, CardHeader, EmptyState, Input, Select, Skeleton } from '@/components/ui'
import { PaymentStatusBadge, RentalStatusBadge } from '@/features/rentals/components/RentalBadges'
import type { ComplianceOptions } from '@/lib/compliance/expiry'
import { formatDate } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'

import { CUSTOMER_RENTAL_LIMIT } from '../api'
import { useCustomerRentals } from '../queries'
import {
  CUSTOMER_RENTAL_FILTERS,
  EMPTY_RENTAL_QUERY,
  filterCustomerRentals,
  isNarrowed,
  type CustomerRentalFilter,
  type CustomerRentalQuery,
} from '../rental-filters'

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
 *
 * RD-1, section 5.4. Search and a lifecycle filter narrow WHAT IS SHOWN and
 * nothing else. They run over the rows already loaded -- see the note on the
 * cap below -- they re-sort nothing, and they touch no figure: the predicates
 * live in `../rental-filters` and read only the reference, the vehicle and
 * the lifecycle. A customer's financial position is read from
 * `customer_financial_summary` on the Financials tab and is unaffected by
 * whatever is typed here, which is the point: a filter that changed a total
 * would be a second financial calculation.
 */
export function CustomerRentalsPanel({
  customerId,
  compliance,
  locale,
}: CustomerRentalsPanelProps) {
  const rentalsQuery = useCustomerRentals(customerId)
  const rentals = rentalsQuery.data ?? []
  const isCapped = rentals.length === CUSTOMER_RENTAL_LIMIT

  const [query, setQuery] = useState<CustomerRentalQuery>(EMPTY_RENTAL_QUERY)
  const visible = filterCustomerRentals(rentals, query)
  const narrowed = isNarrowed(query)
  const searchId = useId()
  const filterId = useId()

  const day = (value: string) =>
    formatDate(new Date(value), { locale, timeZone: compliance.timeZone })

  return (
    <>
      <CardHeader
        title="Contracts"
        description={
          isCapped
            ? // The cap is on the READ, so it bounds what search can reach. Saying
              // "the 25 most recent" while a search box sits underneath would let
              // a reader conclude that an older contract does not exist.
              `The ${CUSTOMER_RENTAL_LIMIT} most recent, which is also what search and filters look through. Older ones are in Rentals.`
            : 'Every contract in this customer’s name, draft quotations included and marked as such.'
        }
      />

      {rentals.length > 0 ? (
        <div className="border-line flex flex-wrap items-center gap-2 border-b px-5 pb-4">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search
              className="text-ink-subtle pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              id={searchId}
              type="search"
              value={query.search}
              onChange={(event) =>
                setQuery((current) => ({ ...current, search: event.target.value }))
              }
              placeholder="Reference, vehicle or plate"
              aria-label="Search this customer’s contracts"
              className="ps-9"
            />
          </div>

          <div className="w-full sm:w-56">
            <Select
              id={filterId}
              aria-label="Filter contracts by state"
              value={query.lifecycle}
              onChange={(event) =>
                setQuery((current) => ({
                  ...current,
                  lifecycle: event.target.value as CustomerRentalFilter,
                }))
              }
              options={CUSTOMER_RENTAL_FILTERS.map(([value, label]) => ({ value, label }))}
            />
          </div>

          {narrowed ? (
            <div className="flex items-center gap-2">
              <p className="text-ink-subtle text-[0.75rem]" role="status">
                {visible.length} of {rentals.length}
              </p>
              <Button size="sm" variant="ghost" onClick={() => setQuery(EMPTY_RENTAL_QUERY)}>
                Clear
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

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
        ) : visible.length === 0 ? (
          /*
            Nothing matched is not the same as nothing exists, and the two must
            not share a message: one says this customer has never hired, the
            other says a search found nothing.
          */
          <EmptyState
            size="sm"
            icon={SearchX}
            title="No contract matches"
            description={
              isCapped
                ? `Nothing in the ${CUSTOMER_RENTAL_LIMIT} most recent contracts matches. An older one may exist — look in Rentals.`
                : 'Nothing in this customer’s contracts matches what you are looking for.'
            }
            action={
              <Button size="sm" variant="secondary" onClick={() => setQuery(EMPTY_RENTAL_QUERY)}>
                Clear search and filters
              </Button>
            }
          />
        ) : (
          <ul className="divide-line divide-y">
            {visible.map((rental) => (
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

                {/*
                  `returned_at` is passed so a hire that is back but not yet
                  closed reads "Returned" rather than "Out". The badge already
                  knew how to say it; this list was not telling it, so a
                  returned vehicle looked as though it were still with the
                  customer.
                */}
                <RentalStatusBadge status={rental.status} returnedAt={rental.returned_at} />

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
