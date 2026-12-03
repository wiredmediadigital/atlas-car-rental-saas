import { Button, Card } from '@/components/ui'
import {
  describePricing,
  isRentalPricingModel,
  usageCaveat,
} from '@/features/rentals/distance-pricing'
import { formatMoney } from '@/lib/money/money'

import type { PublicVehicle } from '../api'

/**
 * The exact words an unavailable car carries.
 *
 * One sentence for every reason — booked by someone else, in the workshop,
 * withdrawn from service. A renter has no business knowing which, and an agency
 * has no interest in telling them: "in maintenance" invites a question about
 * the condition of the rest of the fleet.
 */
export const UNAVAILABLE_LABEL = 'not free for these dates'

export interface VehicleCardProps {
  vehicle: PublicVehicle
  /** Absent when the agency is not taking requests; the card is then a listing. */
  onRequest?: (vehicle: PublicVehicle) => void
}

function specLine(vehicle: PublicVehicle): string {
  const parts = [
    vehicle.year === null ? null : String(vehicle.year),
    vehicle.category,
    vehicle.transmission === 'automatic'
      ? 'Automatic'
      : vehicle.transmission === 'manual'
        ? 'Manual'
        : null,
    vehicle.seats === null ? null : `${vehicle.seats} seats`,
    vehicle.doors === null ? null : `${vehicle.doors} doors`,
  ]
  return parts.filter((part): part is string => part !== null && part !== '').join(' · ')
}

export function VehicleCard({ vehicle, onRequest }: VehicleCardProps) {
  const name = `${vehicle.make} ${vehicle.model}`
  const total = formatMoney(vehicle.quotedTotalMinor, vehicle.currency)
  const nights = vehicle.billableDays === 1 ? '1 day' : `${vehicle.billableDays} days`

  /*
   * How this vehicle is priced, in the words the agency set it up with.
   *
   * The card used to say "<total>" and "<rate> per day" for every vehicle.
   * For a van hired on a starting charge that is a false statement twice
   * over: the charge is not per day, and the total is not the total because
   * the distance has not happened yet. Both are stated honestly now, and a
   * usage-priced vehicle carries the caveat instead of a confident figure.
   */
  const model = isRentalPricingModel(vehicle.pricingModel) ? vehicle.pricingModel : 'daily'
  const terms = {
    pricingModel: model,
    dailyRateMinor: vehicle.dailyRateMinor,
    baseChargeMinor: vehicle.baseChargeMinor,
    distanceRateMinor: vehicle.distanceRateMinor,
    includedDistance: vehicle.includedDistance,
  }
  const priceLine = describePricing(terms, vehicle.distanceUnit, (minor) =>
    formatMoney(minor, vehicle.currency),
  )
  const caveat = usageCaveat(model, vehicle.distanceUnit)

  return (
    <Card
      className={
        // Dimmed rather than hidden: an agency's page showing three of its
        // eight cars on a busy weekend reads as an agency with three cars.
        vehicle.isAvailable ? 'overflow-hidden' : 'overflow-hidden opacity-60'
      }
      data-testid="vehicle-card"
    >
      {vehicle.imageUrl === null ? (
        <div className="bg-surface-muted aspect-[16/10] w-full" aria-hidden="true" />
      ) : (
        <img
          src={vehicle.imageUrl}
          alt={name}
          className="aspect-[16/10] w-full object-cover"
          loading="lazy"
        />
      )}

      <div className="space-y-3 p-5">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">{name}</h3>
          <p className="text-ink-muted text-[0.8125rem]">{specLine(vehicle)}</p>
        </div>

        <div className="space-y-0.5">
          <p className="text-base font-semibold">
            {total}
            {caveat === null ? null : (
              <span className="text-ink-muted ms-1 text-[0.8125rem] font-normal">+ distance</span>
            )}
          </p>
          <p className="text-ink-muted text-[0.8125rem]">
            {priceLine} · {nights}
          </p>
          {caveat === null ? null : <p className="text-ink-subtle text-[0.75rem]">{caveat}</p>}
        </div>

        {vehicle.isAvailable ? (
          onRequest === undefined ? null : (
            <Button type="button" variant="primary" fullWidth onClick={() => onRequest(vehicle)}>
              Request this car
            </Button>
          )
        ) : (
          <p className="text-ink-muted text-[0.8125rem]">{UNAVAILABLE_LABEL}</p>
        )}
      </div>
    </Card>
  )
}
