import { Alert, Button, Dialog, DialogContent } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'

import { CADENCE_LABELS, CADENCE_PHRASES } from '../catalogue'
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
 * CAPACITY IS CHECKED HERE AND DECIDED ELSEWHERE. RD-UAT-008, owner UAT
 * 2027-01-01: an agency with 29 vehicles opened the review for Pro, which
 * covers 20, read an accurate warning that the move was not allowed, and
 * found the confirm button still enabled. Pressing it reached a refusal from
 * the Edge Function, which is the authority and is unchanged — but a button
 * that is offered and then refuses is a button that teaches people the
 * interface is unreliable. Where the fleet definitely does not fit, confirm is
 * now disabled and says why.
 *
 * IT IS STILL NOT THE GATE. `capacity.kind === 'unknown'` — an operator-set
 * ceiling, or a plan whose allowance this page does not hold — leaves the
 * button enabled, because a verdict we could not reach is not a refusal. The
 * server checks every change it is asked for, and fails closed when it cannot
 * read a limit. Nothing is archived, removed or disabled by looking at this
 * screen.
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

/**
 * RD-UAT-008, owner UAT 2027-01-01. A BILLING CYCLE IS NOT A PLAN CHANGE.
 *
 * Switching Business monthly to Business yearly was announced as "Moving from
 * Business to Business" and confirmed with "Change to Business" — two
 * sentences that name the same plan twice and never mention the thing actually
 * changing. The plan is unchanged and says so; the cycle is named.
 */
function cadencePhrase(cadence: ReviewPrice['cadence']): string | null {
  return cadence ? CADENCE_LABELS[cadence].toLowerCase() : null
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

  const isCycleOnly = review.change === 'interval'
  const fromCadence = from ? cadencePhrase(from.cadence) : null
  const toCadence = cadencePhrase(to.cadence)

  // Only a DEFINITE mismatch blocks. See the note at the top of this file.
  const blocked = capacity.kind === 'exceeds'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={TITLES[mode]}
        description={
          mode === 'checkout'
            ? `You will be taken to our payment provider to start ${to.label}.`
            : isCycleOnly
              ? `${to.label} stays exactly as it is. Only how often you are billed changes${
                  fromCadence && toCadence ? `, from ${fromCadence} to ${toCadence}` : ''
                }.`
              : `Moving from ${from ? from.label : 'your current plan'} to ${to.label}.`
        }
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button variant="primary" isLoading={isPending} disabled={blocked} onClick={onConfirm}>
              {mode === 'checkout'
                ? 'Continue to payment'
                : isCycleOnly && toCadence
                  ? `Switch to ${toCadence} billing`
                  : `Change to ${to.label}`}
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

          {isCycleOnly ? (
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
              by looking at this screen, and this change cannot be confirmed until the fleet fits.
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
