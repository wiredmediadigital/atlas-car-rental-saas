import { BatteryMedium, Banknote, CalendarClock, Fuel, Gauge } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { rentalDetailPath } from '@/app/routes/paths'
import { energyLabel, isBatteryPowered } from '@/features/vehicles/energy'
import {
  describeReadingSource,
  type VehicleReading,
  type VehicleReadings,
} from '@/features/vehicles/readings'
import { formatDateTime } from '@/lib/datetime/format'
import { formatMoney } from '@/lib/money/money'
import type { FuelType } from '@/types/database'

/*
 * The readings come from `@/features/vehicles/readings`, which owns the
 * authoritative access. This file renders them and does not query.
 *
 * Each reading carries its OWN timestamp and provenance, and that is not
 * incidental: the odometer comes from the vehicle's own record and the
 * percentage comes from the last recorded return. They are two different facts,
 * taken at two different moments, and one shared caption would misdescribe at
 * least one of them.
 *
 * NOTHING HERE IS TELEMETRY. A tracker's odometer is a different number from a
 * different source and is shown, labelled as the tracker's, on the tracking
 * card. These are hand-recorded readings.
 */
export type { VehicleReadings }

export interface VehicleSummaryMetricsProps {
  readings: VehicleReadings | null
  fuelType: FuelType | null
  distanceUnit: string
  dailyRateMinor: number
  currency: string
  rental: {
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

const NOT_RECORDED = 'Not recorded'

/**
 * Four numbers a desk wants before it does anything else with a car.
 *
 * How far it has gone, how full it is, what it costs a day, and whether it is
 * out. They are one row on a desktop and two columns on a phone, and each one
 * says "Not recorded" rather than a dash or a zero when nothing is known —
 * a dash reads as "none" and a zero is a lie.
 */
export function VehicleSummaryMetrics({
  readings,
  fuelType,
  distanceUnit,
  dailyRateMinor,
  currency,
  rental,
  locale,
  timeZone,
}: VehicleSummaryMetricsProps) {
  const number = new Intl.NumberFormat(locale)

  const odometer = readings?.odometer.value ?? null
  const energyPercent = readings?.energyPercent.value ?? null

  /**
   * One reading's own caption — when it was taken and where it came from.
   *
   * Per reading, never shared. A vehicle whose mileage has not moved since it
   * was added has an odometer with no timestamp, while its percentage may carry
   * one from a return last week; captioning both with either would be wrong.
   */
  const captionFor = (reading: VehicleReading<number> | undefined): string => {
    const when = reading?.recordedAt
      ? `Recorded ${formatDateTime(new Date(reading.recordedAt), { locale, timeZone })}`
      : null
    const whence = describeReadingSource(reading?.source ?? null)
    if (when && whence) return `${when}, from ${whence}`
    if (when) return when
    if (whence) return `From ${whence}`
    return 'Recorded by your team, not by a tracker'
  }

  const label = energyLabel(fuelType)
  const EnergyIcon = isBatteryPowered(fuelType) ? BatteryMedium : Fuel

  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric
        icon={Gauge}
        label="Last recorded odometer"
        value={odometer === null ? NOT_RECORDED : `${number.format(odometer)} ${distanceUnit}`}
        isRecorded={odometer !== null}
        caption={
          odometer === null ? 'No reading has been entered.' : captionFor(readings?.odometer)
        }
      />

      <Metric
        icon={EnergyIcon}
        label={`Last recorded ${label.toLowerCase()}`}
        /* `=== null`, never a truthiness test: a recorded 0% is a reading. */
        value={energyPercent === null ? NOT_RECORDED : `${number.format(energyPercent)}%`}
        isRecorded={energyPercent !== null}
        caption={
          energyPercent === null
            ? `No ${label.toLowerCase()} level has been recorded.`
            : captionFor(readings?.energyPercent)
        }
      />

      <Metric
        icon={Banknote}
        label="Base daily rate"
        value={formatMoney(dailyRateMinor, currency, { locale })}
        isRecorded
        caption="Before any contract discount or extras."
      />

      <RentalMetric rental={rental} locale={locale} timeZone={timeZone} />
    </dl>
  )
}

function RentalMetric({
  rental,
  locale,
  timeZone,
}: Pick<VehicleSummaryMetricsProps, 'rental' | 'locale' | 'timeZone'>) {
  if (rental.current_rental_reference && rental.current_rental_ends_at) {
    return (
      <Metric
        icon={CalendarClock}
        label="Out on contract"
        value={
          rental.current_rental_id ? (
            <Link
              to={rentalDetailPath(rental.current_rental_id)}
              className="identifier text-ink hover:underline"
            >
              {rental.current_rental_reference}
            </Link>
          ) : (
            <span className="identifier text-ink">{rental.current_rental_reference}</span>
          )
        }
        isRecorded
        caption={`Due back ${formatDateTime(new Date(rental.current_rental_ends_at), { locale, timeZone })}`}
      />
    )
  }

  if (rental.next_rental_reference && rental.next_rental_starts_at) {
    return (
      <Metric
        icon={CalendarClock}
        label="Next reservation"
        value={
          rental.next_rental_id ? (
            <Link
              to={rentalDetailPath(rental.next_rental_id)}
              className="identifier text-ink hover:underline"
            >
              {rental.next_rental_reference}
            </Link>
          ) : (
            <span className="identifier text-ink">{rental.next_rental_reference}</span>
          )
        }
        isRecorded
        caption={`From ${formatDateTime(new Date(rental.next_rental_starts_at), { locale, timeZone })}`}
      />
    )
  }

  /*
   * The caption says only what this tile knows, which is about now and next.
   *
   * It used to read "No contract references this vehicle" — a claim about the
   * WHOLE record, and false for any car that has ever been hired out. The two
   * rental columns this tile reads carry the ACTIVE contract and the next
   * RESERVED one, and both are empty the moment a hire is returned; a vehicle
   * with forty completed contracts behind it lands here exactly like one that
   * has never left the lot. How many contracts reference the vehicle is a
   * different fact, read from the usage query and stated on the Rentals tab.
   */
  return (
    <Metric
      icon={CalendarClock}
      label="Current or next contract"
      value="None booked"
      isRecorded={false}
      caption="No active or upcoming contracts."
    />
  )
}

interface MetricProps {
  icon: ComponentType<{ className?: string }>
  label: string
  value: ReactNode
  /** False renders the value in the muted treatment an absence deserves. */
  isRecorded: boolean
  caption: string
}

function Metric({ icon: Icon, label, value, isRecorded, caption }: MetricProps) {
  return (
    <div className="bg-surface border-line min-w-0 rounded-lg border p-3 shadow-raised">
      <dt className="text-ink-subtle flex items-center gap-1.5 text-[0.75rem]">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">{label}</span>
      </dt>
      <dd
        data-numeric=""
        className={
          isRecorded
            ? 'text-ink mt-1 text-[0.9375rem] font-semibold break-words'
            : 'text-ink-subtle mt-1 text-[0.9375rem] font-medium break-words'
        }
      >
        {value}
      </dd>
      <p className="text-ink-subtle mt-0.5 text-[0.6875rem] leading-4 break-words">{caption}</p>
    </div>
  )
}
