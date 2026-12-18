import { CalendarDays, CalendarPlus2, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'

import { formatMoney } from '@/lib/money/money'
import { formatDateTime } from '@/lib/datetime/format'
import { useOrganization } from '@/features/workspace/workspace-context'

import { fetchOptionalProductTimeline } from '../api'
import {
  describeOptionalProductPricing,
  isOptionalProductCommitted,
} from '../optional-product-period'

interface TimelineTax {
  display_name: string
  rate_ppm: number
  tax_minor: number
}

interface TimelineRow {
  line_item_id: string
  selection_id: string
  product_name: string
  lifecycle_class: string
  pricing_basis: string
  unit_price_minor: number
  currency: string
  quantity: number
  service_starts_at: string
  service_ends_at: string
  billable_days: number
  is_extension: boolean
  amount_minor: number
  tax_components: TimelineTax[]
  rental_status: string
  is_reversed: boolean
  rental_is_commenced: boolean
}

export function OptionalProductTimeline({ rentalId }: { rentalId: string }) {
  const organization = useOrganization()
  const query = useQuery({
    queryKey: ['organization', organization.id, 'rentals', rentalId, 'optional-product-timeline'],
    queryFn: () => fetchOptionalProductTimeline(rentalId) as unknown as Promise<TimelineRow[]>,
  })
  if (query.isLoading || query.isError || !query.data?.length) return null
  const grouped = new Map<string, TimelineRow[]>()
  for (const row of query.data)
    grouped.set(row.selection_id, [...(grouped.get(row.selection_id) ?? []), row])
  const date = (value: string) =>
    formatDateTime(new Date(value), {
      locale: organization.locale,
      timeZone: organization.time_zone,
    })
  const money = (minor: number, currency: string) =>
    formatMoney(minor, currency, { locale: organization.locale })

  return (
    <section className="space-y-3" aria-label="Optional Product service periods">
      {[...grouped.entries()].map(([selectionId, periods]) => {
        const first = periods[0]!
        const protection = first.lifecycle_class === 'full_duration_protection'
        const handedOver = first.rental_is_commenced
        const locked = protection && handedOver
        const committed = !protection && isOptionalProductCommitted(first, handedOver)
        return (
          <div key={selectionId} className="border-line bg-surface-muted rounded-md border p-3">
            <div className="flex items-center gap-2">
              {protection ? (
                <ShieldCheck aria-hidden="true" className="text-brand-700 size-4" />
              ) : (
                <CalendarDays aria-hidden="true" className="text-brand-700 size-4" />
              )}
              <h4 className="text-ink text-sm font-medium">{first.product_name}</h4>
              {protection ? (
                <span className="text-ink-subtle text-xs">Full-duration protection</span>
              ) : null}
              {locked && !first.is_reversed ? (
                <span className="text-ink-subtle inline-flex items-center gap-1 text-xs">
                  <LockKeyhole aria-hidden="true" className="size-3.5" />
                  Locked after commencement
                </span>
              ) : null}
              {committed && !first.is_reversed ? (
                <span className="text-ink-subtle inline-flex items-center gap-1 text-xs">
                  <LockKeyhole aria-hidden="true" className="size-3.5" />
                  Service committed
                </span>
              ) : null}
            </div>
            <ol className="border-line mt-3 ml-2 space-y-2 border-l pl-4">
              {periods.map((period) => (
                <li
                  key={period.line_item_id}
                  className={`relative text-xs${period.is_reversed ? ' text-ink-subtle' : ''}`}
                >
                  <span
                    className="bg-brand-600 absolute -left-[1.32rem] top-1 size-2 rounded-full"
                    aria-hidden="true"
                  />
                  <p className="text-ink inline-flex items-center gap-1.5 font-medium">
                    {period.is_extension ? (
                      <CalendarPlus2 aria-hidden="true" className="size-3.5" />
                    ) : (
                      <CalendarDays aria-hidden="true" className="size-3.5" />
                    )}
                    {period.is_reversed
                      ? 'Reversed charge'
                      : period.is_extension
                        ? 'Additional extension period'
                        : period.pricing_basis === 'per_day'
                          ? 'Agreed service period'
                          : 'Period recorded when selected'}
                    {period.pricing_basis === 'per_day' ? (
                      <span className="text-ink-subtle">
                        · {period.billable_days} billable day
                        {period.billable_days === 1 ? '' : 's'}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-ink-subtle">
                    {date(period.service_starts_at)} – {date(period.service_ends_at)}
                  </p>
                  <p className="text-ink-subtle">
                    {describeOptionalProductPricing({
                      pricingBasis: period.pricing_basis,
                      unitPrice: money(period.unit_price_minor, period.currency),
                      quantity: period.quantity,
                      billableDays: period.billable_days,
                    })}
                    {' · Net '}
                    {money(period.amount_minor, period.currency)}
                  </p>
                  {period.tax_components.map((tax) => (
                    <p
                      key={`${period.line_item_id}-${tax.display_name}`}
                      className="text-ink-subtle"
                    >
                      {tax.display_name} (
                      {(tax.rate_ppm / 10_000).toLocaleString(organization.locale, {
                        maximumFractionDigits: 4,
                      })}
                      %): {money(tax.tax_minor, period.currency)}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          </div>
        )
      })}
    </section>
  )
}
