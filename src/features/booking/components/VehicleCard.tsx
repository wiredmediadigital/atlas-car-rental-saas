import { Button, Card } from '@/components/ui'
import {
  describePricing,
  isRentalPricingModel,
  usageCaveat,
} from '@/features/rentals/distance-pricing'
import { recordedEquipment } from '@/features/vehicles/equipment'
import { bodyTypeLabel, drivetrainLabel, luggageLabel } from '@/features/vehicles/specifications'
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

/**
 * The one line under the name: what the car IS.
 *
 * Every part is dropped when it is unrecorded rather than printed as "not
 * recorded" — a visitor choosing a car does not need to be told what the
 * agency has not got round to typing in, and a card reading "2021 · not
 * recorded · not recorded" looks like a broken listing. Nothing is inferred to
 * fill a gap: a Clio with no body type recorded is not called a hatchback here.
 *
 * Body type sits beside the category rather than replacing it: the category is
 * the agency's own class ("Economy"), the body type is the shape of the car,
 * and the two are different answers even when an agency has typed the same
 * word into both.
 */
function specLine(vehicle: PublicVehicle): string {
  const parts = [
    vehicle.year === null ? null : String(vehicle.year),
    vehicle.category,
    bodyTypeLabel(vehicle.bodyType),
    vehicle.transmission === 'automatic'
      ? 'Automatic'
      : vehicle.transmission === 'manual'
        ? 'Manual'
        : null,
    drivetrainLabel(vehicle.drivetrain),
    vehicle.seats === null ? null : `${vehicle.seats} seats`,
    vehicle.doors === null ? null : `${vehicle.doors} doors`,
    luggageLabel(vehicle.luggageCapacity),
  ]
  return parts.filter((part): part is string => part !== null && part !== '').join(' · ')
}

/** How many equipment chips a card shows before it says "+n more". */
const EQUIPMENT_SHOWN = 4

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

  /*
   * What is FITTED to the car, which is part of what the car costs and not an
   * extra on top of it. Nothing on this card carries a price beside a feature,
   * and nothing may: a visitor who sees "Bluetooth" here is reading a fact
   * about the vehicle, not an option they will be billed for. The chargeable
   * things an agency hires out are optional products and are not on this page.
   *
   * Only what is recorded is shown. A car with nothing recorded shows no
   * equipment row at all rather than fourteen greyed-out crosses, because an
   * unticked box means "nobody said", and telling a stranger a car has no
   * reversing camera on that basis is how an argument starts at the counter.
   */
  const equipment = recordedEquipment(vehicle.equipment)
  const shown = equipment.slice(0, EQUIPMENT_SHOWN)
  const remaining = equipment.length - shown.length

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
          {/*
            RD-2, section 6.7. SEPARATE FROM THE PRICE, and in its own
            sentence, because a deposit is refundable and a rental charge is
            not -- a visitor who reads them as one number has been misled.
            Omitted entirely when it could not be resolved, rather than shown
            as zero: "no deposit" and "we could not work it out" are different
            things to tell a stranger.
          */}
          {vehicle.securityDepositMinor === null ? null : (
            <p className="text-ink-subtle text-[0.75rem]">
              {vehicle.securityDepositMinor === 0
                ? 'No security deposit required.'
                : `Refundable security deposit ${formatMoney(
                    vehicle.securityDepositMinor,
                    vehicle.currency,
                  )}, held separately from the rental charge.`}
            </p>
          )}
        </div>

        {shown.length === 0 ? null : (
          <ul className="flex flex-wrap gap-1.5" aria-label="Equipment">
            {shown.map((feature) => (
              <li
                key={feature.value}
                className="border-line bg-surface-muted flex min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5"
              >
                <feature.icon className="text-ink-subtle size-3 shrink-0" aria-hidden="true" />
                <span className="text-ink-muted text-[0.6875rem] leading-4">{feature.label}</span>
              </li>
            ))}
            {remaining > 0 ? (
              <li className="text-ink-subtle px-1 py-0.5 text-[0.6875rem] leading-4">
                +{remaining} more
              </li>
            ) : null}
          </ul>
        )}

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
