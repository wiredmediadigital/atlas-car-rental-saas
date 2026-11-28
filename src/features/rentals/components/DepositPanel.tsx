import { Badge, Card, CardBody, CardHeader } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import { cn } from '@/lib/utils/cn'
import type { DepositRelease } from '@/types/database'

import { settlementLabel, settlementTone, type DepositPosition } from '../deposits'

export interface DepositPanelProps {
  currency: string
  locale: string
  position: DepositPosition
  releases: readonly DepositRelease[]
  isLoading?: boolean
}

interface Figure {
  label: string
  value: number
  hint: string
  emphasis?: boolean
}

/**
 * The deposit, told as five different kinds of money rather than one balance.
 *
 * Conflating any two of these is a real error, and the agency pays for it:
 *
 *   Collected   external money in. It never falls, which is why "still to
 *               collect" is measured against it rather than against what is
 *               held. The old interface measured against held and so asked the
 *               desk to re-collect deposits it had deliberately spent.
 *   Applied     held money used to settle a charge. An INTERNAL transfer — no
 *               cash moved and the customer was not refunded.
 *   Refunded    external money out, back to the customer. Only this.
 *   Held        what the agency is still holding.
 *   Authorized  approved to return but not yet paid. Still held, still the
 *               agency's responsibility, and already committed — so it cannot
 *               be applied to a charge as well.
 *
 * Every figure is read from app.rental_deposit_position. Nothing is recomputed
 * here: a second, independently derived balance is how a screen ends up
 * telling a customer one number and the books another.
 */
export function DepositPanel({
  currency,
  locale,
  position,
  releases,
  isLoading = false,
}: DepositPanelProps) {
  const cash = (minor: number) => formatMoney(minor, currency, { locale })
  const openReleases = releases.filter(
    (release) => release.settled_at === null && release.cancelled_at === null,
  )

  if (position.required_minor === 0 && position.collected_minor === 0) {
    return (
      <Card>
        <CardHeader title="Security deposit" />
        <CardBody>
          <p className="text-ink-subtle text-[0.875rem]">
            No deposit is required on this rental, and none has been taken.
          </p>
        </CardBody>
      </Card>
    )
  }

  const figures: Figure[] = [
    {
      label: 'Required',
      value: position.required_minor,
      hint: 'Agreed on the contract',
    },
    {
      label: 'Collected',
      value: position.collected_minor,
      hint: 'Taken from the customer',
    },
    {
      label: 'Applied to charges',
      value: position.applied_minor,
      hint: 'Used to settle charges, not refunded',
    },
    {
      label: 'Refunded',
      value: position.refunded_minor,
      hint: 'Returned to the customer',
    },
    {
      label: 'Held',
      value: position.held_minor,
      hint: 'Still the customer’s money',
      emphasis: true,
    },
  ]

  if (position.outstanding_minor > 0) {
    figures.push({
      label: 'Still to collect',
      value: position.outstanding_minor,
      hint: 'Required, never collected',
    })
  }

  if (position.release_pending_minor > 0) {
    figures.push({
      label: 'Authorized to return',
      value: position.release_pending_minor,
      hint: 'Approved but not yet paid',
    })
  }

  return (
    <Card>
      <CardHeader
        title="Security deposit"
        actions={
          <Badge tone={settlementTone(position.settlement)}>
            {settlementLabel(position.settlement)}
          </Badge>
        }
      />
      <CardBody>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {figures.map((figure) => (
            <div key={figure.label} className="min-w-0">
              <dt className="text-ink-subtle text-[0.75rem]">{figure.label}</dt>
              <dd
                data-numeric=""
                className={cn(
                  'truncate text-[0.9375rem]',
                  figure.emphasis ? 'font-semibold' : undefined,
                )}
              >
                {isLoading ? '—' : cash(figure.value)}
              </dd>
              <p className="text-ink-subtle text-[0.6875rem]">{figure.hint}</p>
            </div>
          ))}
        </dl>

        {position.release_pending_minor > 0 ? (
          <p className="text-ink-subtle mt-4 text-[0.75rem]">
            {cash(position.release_pending_minor)} has been authorized to return but{' '}
            <strong>has not been paid yet</strong>. It is still held, and it cannot be applied to a
            charge while that authorization stands. {cash(position.available_minor)} is available to
            use.
          </p>
        ) : null}

        {position.applied_minor > 0 ? (
          <p className="text-ink-subtle mt-2 text-[0.75rem]">
            {cash(position.applied_minor)} of the deposit was used to settle charges on this rental.
            That is not a refund — the customer did not get that money back.
          </p>
        ) : null}

        {openReleases.length > 0 ? (
          <ul className="border-edge mt-4 space-y-2 border-t pt-3">
            {openReleases.map((release) => (
              <li key={release.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[0.8125rem]">
                  <span data-numeric="" className="font-medium">
                    {cash(release.amount_minor)}
                  </span>{' '}
                  authorized to return
                  {release.reason ? (
                    <span className="text-ink-subtle"> — {release.reason}</span>
                  ) : null}
                </span>
                <Badge tone="caution">Awaiting payment</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </CardBody>
    </Card>
  )
}
