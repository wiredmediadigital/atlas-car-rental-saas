import { CalendarClock } from 'lucide-react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { Card, CardBody, CardHeader, EmptyState } from '@/components/ui'
import { formatDateTime } from '@/lib/datetime/format'

export interface VehicleRentalActivityProps {
  vehicle: {
    current_rental_id: string | null
    current_rental_reference: string | null
    current_rental_ends_at: string | null
    next_rental_id: string | null
    next_rental_reference: string | null
    next_rental_starts_at: string | null
  }
  locale: string
  timeZone: string
}

/**
 * What this vehicle is committed to now and next.
 *
 * The two facts come from the fleet read model's own availability columns, and
 * they are left exactly as they were: this card does not decide what "out" or
 * "reserved" means, it reports what the database already derived.
 *
 * What changed is what it says when there is nothing. It used to answer "No
 * contracts booked" and then add that some number of contracts referenced the
 * vehicle and that the list was in Contracts — true, unhelpful, and read as a
 * contradiction. The history now sits directly underneath, so the empty state
 * points at it instead of apologising for itself.
 */
export function VehicleRentalActivity({ vehicle, locale, timeZone }: VehicleRentalActivityProps) {
  const hasAny = Boolean(vehicle.current_rental_reference ?? vehicle.next_rental_reference)

  return (
    <Card>
      <CardHeader
        title="Current and upcoming"
        description="What this vehicle is committed to right now."
      />
      <CardBody className="space-y-3">
        {!hasAny ? (
          <EmptyState
            size="sm"
            icon={CalendarClock}
            title="Not out and nothing reserved"
            description="This vehicle is free. Everything it has been booked on, including completed and cancelled contracts, is in the history below."
          />
        ) : (
          <dl className="space-y-3">
            {vehicle.current_rental_reference && vehicle.current_rental_ends_at ? (
              <Entry
                term="Out on"
                reference={vehicle.current_rental_reference}
                rentalId={vehicle.current_rental_id}
                detail={`Due back ${formatDateTime(new Date(vehicle.current_rental_ends_at), { locale, timeZone })}`}
              />
            ) : null}

            {vehicle.next_rental_reference && vehicle.next_rental_starts_at ? (
              <Entry
                term="Next booking"
                reference={vehicle.next_rental_reference}
                rentalId={vehicle.next_rental_id}
                detail={`From ${formatDateTime(new Date(vehicle.next_rental_starts_at), { locale, timeZone })}`}
              />
            ) : null}
          </dl>
        )}
      </CardBody>
    </Card>
  )
}

function Entry({
  term,
  reference,
  rentalId,
  detail,
}: {
  term: string
  reference: string
  rentalId: string | null
  detail: string
}) {
  return (
    <div className="border-line min-w-0 rounded-md border p-3">
      <dt className="text-ink-subtle text-[0.6875rem] leading-4">{term}</dt>
      <dd className="mt-0.5 min-w-0">
        {rentalId ? (
          <Link
            to={rentalDetailPath(rentalId)}
            aria-label={`Open contract ${reference}`}
            className="identifier text-ink focus-visible:outline-brand-500 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {reference}
          </Link>
        ) : (
          <span className="identifier text-ink">{reference}</span>
        )}
      </dd>
      <dd data-numeric="" className="text-ink-muted mt-0.5 text-[0.75rem] leading-4">
        {detail}
      </dd>
    </div>
  )
}
