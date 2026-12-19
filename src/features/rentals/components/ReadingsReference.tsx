import { Gauge, type LucideIcon } from 'lucide-react'

/**
 * What was last written down, shown beside the boxes asking for what is true now.
 *
 * It is deliberately not a form. Nothing here is an input, nothing here is
 * submitted, and it is styled as an inset note rather than a field group so
 * that a desk reading quickly cannot mistake last week's number for the one it
 * is about to record. "Not recorded" is printed in full where a reading is
 * absent: an empty space reads as a zero to somebody in a hurry, and a missing
 * reading is not a zero.
 *
 * Every figure arrives already resolved. This component decides nothing about
 * which reading is authoritative -- see `features/vehicles/readings.ts` -- and
 * invents nothing when one is missing.
 */
export interface ReadingsReferenceEntry {
  readonly value: number | null
  readonly recordedAt: string | null
  /** Where the number came from, already worded. Null when there is no number. */
  readonly sourceLabel: string | null
}

export interface ReadingsReferenceProps {
  readonly title: string
  readonly description?: string
  readonly odometer: ReadingsReferenceEntry
  readonly energy: ReadingsReferenceEntry
  /** "Fuel" or "Battery", chosen once from the vehicle by `energyLabel`. */
  readonly energyLabel: string
  /** The matching glyph, chosen by `isBatteryPowered`. Decorative; the word is beside it. */
  readonly energyIcon: LucideIcon
  readonly distanceUnit: 'km' | 'mi'
  readonly locale: string
  readonly timeZone: string
  /** An action offered under the readings, such as copying them into the form. */
  readonly children?: React.ReactNode
}

function formatWhen(value: string, locale: string, timeZone: string): string | null {
  const parsed = Date.parse(value)
  if (Number.isNaN(parsed)) return null
  return new Date(parsed).toLocaleString(locale, {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function Line({
  icon: Icon,
  label,
  reading,
  format,
  locale,
  timeZone,
}: {
  icon: LucideIcon
  label: string
  reading: ReadingsReferenceEntry
  format: (value: number) => string
  locale: string
  timeZone: string
}) {
  /*
   * `value === null` and not a falsy test. A recorded 0 -- an empty tank, a
   * brand-new odometer -- is a reading somebody took, and reading it as "not
   * recorded" is the classic way this screen tells a lie.
   */
  const absent = reading.value === null
  const when = reading.recordedAt ? formatWhen(reading.recordedAt, locale, timeZone) : null
  const provenance = [when, reading.sourceLabel].filter(Boolean).join(' · ')

  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-muted inline-flex items-center gap-1.5 text-[0.75rem]">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {label}
      </dt>
      <dd className="text-right">
        <span
          className={absent ? 'text-ink-subtle text-[0.8125rem]' : 'text-ink text-[0.8125rem]'}
          data-numeric={absent ? undefined : ''}
        >
          {absent ? 'Not recorded' : format(reading.value)}
        </span>
        {!absent && provenance ? (
          <span className="text-ink-subtle block text-[0.6875rem]">{provenance}</span>
        ) : null}
      </dd>
    </div>
  )
}

export function ReadingsReference({
  title,
  description,
  odometer,
  energy,
  energyLabel,
  energyIcon,
  distanceUnit,
  locale,
  timeZone,
  children,
}: ReadingsReferenceProps) {
  return (
    <section
      aria-label={title}
      className="border-line bg-surface-inset space-y-2 rounded-md border border-dashed px-3 py-2.5"
    >
      <div>
        <h3 className="text-ink text-[0.8125rem] font-medium">{title}</h3>
        {description ? <p className="text-ink-subtle text-[0.75rem]">{description}</p> : null}
      </div>

      <dl className="space-y-1">
        <Line
          icon={Gauge}
          label={`Odometer (${distanceUnit})`}
          reading={odometer}
          format={(value) => `${value.toLocaleString(locale)} ${distanceUnit}`}
          locale={locale}
          timeZone={timeZone}
        />
        <Line
          icon={energyIcon}
          label={`${energyLabel} (%)`}
          reading={energy}
          format={(value) => `${value}%`}
          locale={locale}
          timeZone={timeZone}
        />
      </dl>

      {children}
    </section>
  )
}
