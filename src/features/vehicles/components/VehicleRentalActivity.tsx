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
  /** Contracts that reference this vehicle, from the usage count. */
  contractCount: number | null
  locale: string
  timeZone: string
}

/**
 * The contracts this vehicle is committed to.
 *
 * Built only from contracts that exist. The fleet view carries exactly two —
 * the one the car is out on and the one it is due on next — and there is no
 * per-vehicle contract list behind it, so this card says what it knows and
 * says plainly that the rest lives in Contracts. Inventing a rental history
 * out of a count would be worse than not having one.
 */
export function VehicleRentalActivity({
  vehicle,
  contractCount,
  locale,
  timeZone,
}: VehicleRentalActivityProps) {
  const hasAny = Boolean(vehicle.current_rental_reference ?? vehicle.next_rental_reference)

  return (
    <Card>
      <CardHeader
        title="Rental activity"
        description="What this vehicle is committed to right now."
      />
      <CardBody className="space-y-3">
        {!hasAny ? (
          <EmptyState
            size="sm"
            icon={CalendarClock}
            title="No contracts booked"
            description="Nothing is out on this vehicle and nothing is reserved against it."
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

        {contractCount !== null ? (
          <p className="border-line text-ink-subtle border-t pt-3 text-[0.75rem] leading-5">
            <span data-numeric="" className="text-ink font-medium">
              {contractCount}
            </span>{' '}
            {contractCount === 1 ? 'contract references' : 'contracts reference'} this vehicle. The
            full list is in Contracts; this page shows only the current and next booking.
          </p>
        ) : null}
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
          <Link to={rentalDetailPath(rentalId)} className="identifier text-ink hover:underline">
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
