import { Card, CardBody, CardHeader } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'

import { describeLimitation, planOf, type CatalogueLimitation, type TierOffer } from '../catalogue'
import { tierAllowanceText } from '../usage'

/**
 * The three plans side by side.
 *
 * ONLY WHAT IS ENFORCED APPEARS AS A DIFFERENCE. Two rows carry an entitlement
 * the database actually authors — the vehicle allowance and the public booking
 * page — and the price rows carry what the catalogue charges. There is no
 * invented ladder of "priority support" or "advanced reporting": every other
 * part of the product is in every plan, and the footnote says so once instead
 * of implying otherwise three times.
 *
 * A GAP IS SHOWN AS A GAP. A tier not sold on a cadence reads "Not sold", not
 * an empty cell and not the other cadence's price. Anything that stops the
 * comparison being accurate is printed under the table rather than smoothed
 * over: an owner comparing plans is entitled to know the comparison is partial.
 */

export interface PlanComparisonProps {
  offers: readonly TierOffer[]
  locale: string
  /** The tier the agency is on, marked in the header. */
  currentTierKey: string | null
  limitations: readonly CatalogueLimitation[]
}

function Cell({
  children,
  isCurrent,
  className,
}: {
  children: React.ReactNode
  isCurrent: boolean
  className?: string
}) {
  return (
    <td
      className={cn(
        'px-3 py-2.5 text-[0.8125rem] align-top',
        isCurrent ? 'bg-brand-50/40' : null,
        className,
      )}
    >
      {children}
    </td>
  )
}

export function PlanComparison({
  offers,
  locale,
  currentTierKey,
  limitations,
}: PlanComparisonProps) {
  if (offers.length === 0) return null

  const price = (offer: TierOffer, cadence: 'monthly' | 'yearly') => {
    const plan = planOf(offer, cadence)
    if (!plan) return <span className="text-ink-subtle">Not sold</span>
    return (
      <span data-numeric="" className="tabular-nums">
        {formatMoney(plan.amount_minor, plan.currency, { locale })}
      </span>
    )
  }

  const isCurrent = (offer: TierOffer) => offer.tier.key === currentTierKey

  return (
    <Card>
      <CardHeader
        title="Compare plans"
        description="What each plan allows, and what it costs on each cycle."
      />
      <CardBody className="space-y-3 p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] border-collapse text-start">
            <caption className="sr-only">
              Plan allowances and prices, by tier and billing cycle
            </caption>
            <thead>
              <tr className="border-line border-b">
                <th
                  scope="col"
                  className="text-ink-subtle px-3 py-2.5 text-start text-[0.75rem] font-normal"
                >
                  <span className="sr-only">Feature</span>
                </th>
                {offers.map((offer) => (
                  <th
                    key={offer.tier.key}
                    scope="col"
                    className={cn(
                      'px-3 py-2.5 text-start text-[0.8125rem] font-semibold',
                      isCurrent(offer) ? 'bg-brand-50/40' : null,
                    )}
                  >
                    {offer.tier.label}
                    {isCurrent(offer) ? (
                      <span className="text-brand-700 ms-1.5 text-[0.75rem] font-medium">
                        Current
                      </span>
                    ) : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-line divide-y">
              <tr>
                <th
                  scope="row"
                  className="text-ink-muted px-3 py-2.5 text-start text-[0.8125rem] font-normal"
                >
                  Vehicles in service
                </th>
                {offers.map((offer) => (
                  <Cell key={offer.tier.key} isCurrent={isCurrent(offer)}>
                    {tierAllowanceText(offer.tier)}
                  </Cell>
                ))}
              </tr>
              <tr>
                <th
                  scope="row"
                  className="text-ink-muted px-3 py-2.5 text-start text-[0.8125rem] font-normal"
                >
                  Public booking page
                </th>
                {offers.map((offer) => (
                  <Cell key={offer.tier.key} isCurrent={isCurrent(offer)}>
                    {offer.tier.publicBooking ? 'Included' : 'Not included'}
                  </Cell>
                ))}
              </tr>
              <tr>
                <th
                  scope="row"
                  className="text-ink-muted px-3 py-2.5 text-start text-[0.8125rem] font-normal"
                >
                  Billed monthly
                </th>
                {offers.map((offer) => (
                  <Cell key={offer.tier.key} isCurrent={isCurrent(offer)}>
                    {price(offer, 'monthly')}
                  </Cell>
                ))}
              </tr>
              <tr>
                <th
                  scope="row"
                  className="text-ink-muted px-3 py-2.5 text-start text-[0.8125rem] font-normal"
                >
                  Billed yearly
                </th>
                {offers.map((offer) => (
                  <Cell key={offer.tier.key} isCurrent={isCurrent(offer)}>
                    {price(offer, 'yearly')}
                  </Cell>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="space-y-1 px-4 pb-4">
          <p className="text-ink-subtle text-[0.75rem] leading-4">
            Team members are not limited by any plan, and every other part of Pevvy is in all of
            them.
          </p>
          {limitations.map((limitation, index) => (
            <p key={index} className="text-ink-muted text-[0.75rem] leading-4">
              {describeLimitation(limitation)}
            </p>
          ))}
        </div>
      </CardBody>
    </Card>
  )
}
