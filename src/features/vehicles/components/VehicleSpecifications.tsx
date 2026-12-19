import {
  Armchair,
  CalendarDays,
  CarFront,
  Cog,
  DoorOpen,
  Fuel,
  IdCard,
  Palette,
} from 'lucide-react'
import type { ComponentType } from 'react'

import { Card, CardBody, CardHeader } from '@/components/ui'
import { PRICING_MODEL_LABELS, describePricing } from '@/features/rentals/distance-pricing'
import { formatDate } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { VehicleFleetEntry } from '@/types/database'

import {
  BODY_TYPE_ICON,
  DRIVETRAIN_ICON,
  LUGGAGE_ICON,
  bodyTypeLabel,
  drivetrainLabel,
  luggageLabel,
} from '../specifications'

export interface VehicleSpecificationsProps {
  vehicle: VehicleFleetEntry
  distanceUnit: string
  locale: string
  timeZone: string
}

const NOT_RECORDED = 'Not recorded'

/**
 * What this vehicle is, as facts rather than as a table.
 *
 * The Details card this replaces was a two-column definition list where every
 * row cost a full line of vertical space whether it held a VIN or the word
 * "Manual". Here the short facts are a wrapping grid of icon chips and the long
 * ones — the identifiers, the pricing sentence, the notes — keep their own
 * lines, because those are the ones somebody actually reads rather than scans.
 *
 * FUEL TYPE IS NOT A FUEL LEVEL. "Diesel" is what the car drinks; "40%" is how
 * much is in the tank right now, is a recorded reading, and lives in the
 * operational metrics at the top of the page. They are never the same chip.
 *
 * Nothing here is derived from the make or the model. A specification that was
 * not recorded reads "Not recorded" — a plausible guess about a body style is
 * worse than an admission, because somebody will quote it to a customer. That
 * applies to the three added by 20261227100000 exactly as it applies to the
 * five that were already here: BODY TYPE IS NOT READ OFF THE CATEGORY, and a
 * drivetrain is not read off the body type.
 *
 * BODY TYPE AND CATEGORY ARE BOTH SHOWN, because they are different facts. The
 * category is whatever the agency calls this class on its own price list;
 * the body type is what the car is. A fleet where both read "SUV" is an agency
 * that chose to say the same thing twice, not a duplicate this card should be
 * collapsing on their behalf.
 *
 * Colour and model year are in the identity header above and are not repeated
 * here. Equipment is a section of its own, in `VehicleEquipmentCard`, because
 * seventeen possible chips do not belong in a grid sized for one-word facts.
 */
export function VehicleSpecifications({
  vehicle,
  distanceUnit,
  locale,
  timeZone,
}: VehicleSpecificationsProps) {
  const specs: {
    key: string
    icon: ComponentType<{ className?: string }>
    label: string
    value: string
  }[] = [
    { key: 'category', icon: CarFront, label: 'Category', value: vehicle.category ?? NOT_RECORDED },
    {
      key: 'fuel-type',
      icon: Fuel,
      label: 'Fuel type',
      value: formatEnum(vehicle.fuel_type),
    },
    {
      key: 'transmission',
      icon: Cog,
      label: 'Transmission',
      value: formatEnum(vehicle.transmission),
    },
    {
      key: 'seats',
      icon: Armchair,
      label: 'Seats',
      value: vehicle.seats === null ? NOT_RECORDED : String(vehicle.seats),
    },
    {
      key: 'doors',
      icon: DoorOpen,
      label: 'Doors',
      value: vehicle.doors === null ? NOT_RECORDED : String(vehicle.doors),
    },
    {
      key: 'body-type',
      icon: BODY_TYPE_ICON,
      label: 'Body type',
      value: bodyTypeLabel(vehicle.body_type) ?? NOT_RECORDED,
    },
    {
      key: 'drivetrain',
      icon: DRIVETRAIN_ICON,
      label: 'Drivetrain',
      value: drivetrainLabel(vehicle.drivetrain) ?? NOT_RECORDED,
    },
    {
      /*
       * `luggageLabel` returns "0 bags" for a recorded nought rather than
       * folding it into NOT_RECORDED. A vehicle with no boot is a fact worth
       * printing, and it is the more useful of the two statements.
       */
      key: 'luggage',
      icon: LUGGAGE_ICON,
      label: 'Luggage',
      value: luggageLabel(vehicle.luggage_capacity) ?? NOT_RECORDED,
    },
    { key: 'colour', icon: Palette, label: 'Colour', value: vehicle.color ?? NOT_RECORDED },
  ]

  const pricingSentence = describePricing(
    {
      pricingModel: vehicle.pricing_model,
      dailyRateMinor: vehicle.daily_rate_minor,
      baseChargeMinor: vehicle.base_charge_minor,
      distanceRateMinor: vehicle.distance_rate_minor,
      includedDistance: vehicle.included_distance,
    },
    distanceUnit,
    (minor) => formatMoney(minor, vehicle.currency, { locale }),
  )

  return (
    <Card>
      <CardHeader title="Specifications" description="What this vehicle is, as recorded." />

      <CardBody className="space-y-4">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {specs.map((spec) => (
            <div
              key={spec.key}
              className="border-line bg-surface-muted flex min-w-0 items-start gap-2 rounded-md border px-2.5 py-2"
            >
              <spec.icon className="text-ink-subtle mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-ink-subtle text-[0.6875rem] leading-4">{spec.label}</dt>
                <dd
                  data-numeric=""
                  className={
                    spec.value === NOT_RECORDED
                      ? 'text-ink-subtle text-[0.8125rem] leading-5 break-words'
                      : 'text-ink text-[0.8125rem] leading-5 font-medium break-words'
                  }
                >
                  {spec.value}
                </dd>
              </div>
            </div>
          ))}
        </dl>

        {/* The registration is not repeated here. It is in the identity header,
            which stays on screen across every section, so a second copy one
            card down is exactly the accumulation this page is shedding. */}
        <dl className="border-line grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-2">
          <Identifier icon={IdCard} label="VIN / chassis">
            {vehicle.vin ? (
              <span className="identifier text-ink break-all">{vehicle.vin}</span>
            ) : (
              <span className="text-ink-subtle text-[0.8125rem]">{NOT_RECORDED}</span>
            )}
          </Identifier>

          <Identifier icon={CalendarDays} label="Added">
            <span data-numeric="" className="text-ink text-[0.8125rem]">
              {formatDate(new Date(vehicle.created_at), { locale, timeZone })}
            </span>
          </Identifier>
        </dl>

        <div className="border-line border-t pt-4">
          <p className="eyebrow mb-1.5">Pricing</p>
          <p className="text-ink text-[0.8125rem] leading-5 font-medium">
            {PRICING_MODEL_LABELS[vehicle.pricing_model]}
          </p>
          <p
            data-numeric=""
            className="text-ink-muted mt-0.5 text-[0.8125rem] leading-5 break-words"
          >
            {pricingSentence}
          </p>
        </div>

        {vehicle.notes ? (
          <div className="border-line border-t pt-4">
            <p className="eyebrow mb-1.5">Notes</p>
            <p className="text-ink-muted text-[0.8125rem] leading-6 whitespace-pre-line">
              {vehicle.notes}
            </p>
          </div>
        ) : null}
      </CardBody>
    </Card>
  )
}

function Identifier({
  icon: Icon,
  label,
  children,
}: {
  icon: ComponentType<{ className?: string }>
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Icon className="text-ink-subtle mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-ink-subtle text-[0.6875rem] leading-4">{label}</dt>
        <dd className="mt-0.5 min-w-0">{children}</dd>
      </div>
    </div>
  )
}

function formatEnum(value: string | null): string {
  if (!value) return NOT_RECORDED
  return value.replace(/_/g, ' ').replace(/^./, (character) => character.toUpperCase())
}
