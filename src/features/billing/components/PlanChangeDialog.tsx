import { Alert, Button, Dialog, DialogContent } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'

import { CADENCE_PHRASES } from '../catalogue'
import type { ReviewPrice, SubscriptionChangeReview } from '../change-review'

/**
 * The review an owner reads before a subscription change is started.
 *
 * WHAT IT PROMISES AND WHAT IT DOES NOT. The two list prices are exact: they
 * are the catalogue rows the cards were drawn from. The difference between them
 * is a difference of list prices and says so. The charge itself is the payment
 * provider's — prorated against the part of the period already paid for — and
 * this dialog states that rather than estimating it, because an estimate shown
 * beside two exact figures reads as a third exact figure.
 *
 * CAPACITY IS A WARNING, NEVER A GATE. Where the fleet does not fit the plan
 * being proposed the dialog says so plainly and still allows the attempt: the
 * database decides, this is a courtesy ahead of it. Nothing is archived,
 * removed or disabled by looking at this screen.
 */

export interface PlanChangeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  review: SubscriptionChangeReview
  locale: string
  /** `checkout` goes to the provider to pay; `change` changes a live subscription. */
  mode: 'checkout' | 'change'
  isPending: boolean
  onConfirm: () => void
}

function priceText(price: ReviewPrice, locale: string): string {
  const amount = formatMoney(price.amountMinor, price.currency, { locale })
  return price.cadence ? `${amount} ${CADENCE_PHRASES[price.cadence]}` : amount
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
      <dt className="text-ink-muted text-[0.8125rem]">{label}</dt>
      <dd data-numeric="" className="text-[0.8125rem] font-medium tabular-nums">
        {value}
      </dd>
    </div>
  )
}

const TITLES: Record<'checkout' | 'change', string> = {
  checkout: 'Start this subscription',
  change: 'Review this change',
}

export function PlanChangeDialog({
  open,
  onOpenChange,
  review,
  locale,
  mode,
  isPending,
  onConfirm,
}: PlanChangeDialogProps) {
  const { from, to, difference, capacity, featuresLost, featuresGained } = review

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={TITLES[mode]}
        description={
          mode === 'checkout'
            ? `You will be taken to our payment provider to start ${to.label}.`
            : `Moving from ${from ? from.label : 'your current plan'} to ${to.label}.`
        }
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button variant="primary" isLoading={isPending} onClick={onConfirm}>
              {mode === 'checkout' ? 'Continue to payment' : `Change to ${to.label}`}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <dl className="space-y-2">
            {from ? <Row label={`Now — ${from.label}`} value={priceText(from, locale)} /> : null}
            <Row label={`Proposed — ${to.label}`} value={priceText(to, locale)} />
            {difference ? (
              <Row
                label={
                  difference.direction === 'more'
                    ? 'List price goes up by'
                    : 'List price goes down by'
                }
                value={`${formatMoney(difference.amountMinor, difference.currency, { locale })} ${CADENCE_PHRASES[difference.cadence]}`}
              />
            ) : null}
          </dl>

          {review.change === 'interval' ? (
            <p className="text-ink-muted text-[0.8125rem] leading-5">
              This changes how often you are billed. The plan, and everything it allows, stays the
              same.
            </p>
          ) : null}

          {/* Capacity. The fleet number is the server's, not a cached count. */}
          {capacity.kind === 'exceeds' ? (
            <Alert tone="caution" title="Your fleet is larger than this plan allows">
              {to.label} covers {capacity.limit} {capacity.limit === 1 ? 'vehicle' : 'vehicles'} and
              you have {capacity.count}. Retire {capacity.surplus} to move down. Nothing is archived
              by looking at this screen, and the change will be refused until the fleet fits.
            </Alert>
          ) : capacity.kind === 'unknown' ? (
            <Alert tone="info" title="We cannot check your fleet against this plan">
              {capacity.reason} The change is still checked when you confirm it.
            </Alert>
          ) : (
            <p className="text-ink-muted text-[0.8125rem] leading-5">
              Your {capacity.count} {capacity.count === 1 ? 'vehicle' : 'vehicles'} fit {to.label},
              which covers {capacity.limit}. Team members are not limited by any plan.
            </p>
          )}

          {featuresLost.length > 0 ? (
            <Alert tone="caution" title="What this plan does not include">
              <ul className="list-disc space-y-1 ps-4">
                {featuresLost.map((feature) => (
                  <li key={feature.key}>
                    {feature.label} — {feature.description}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}

          {featuresGained.length > 0 ? (
            <div className="text-ink-muted text-[0.8125rem] leading-5">
              <p className="text-ink font-medium">What this plan adds</p>
              <ul className="mt-1 list-disc space-y-1 ps-4">
                {featuresGained.map((feature) => (
                  <li key={feature.key}>
                    {feature.label} — {feature.description}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="text-ink-subtle text-[0.75rem] leading-4">
            {mode === 'checkout'
              ? 'Our payment provider takes the payment and confirms the date your subscription starts. Pevvy never sees your card.'
              : 'Our payment provider works out what you are charged or credited for the rest of this period, and the date the change takes effect. Those figures are shown by the provider, not estimated here.'}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
