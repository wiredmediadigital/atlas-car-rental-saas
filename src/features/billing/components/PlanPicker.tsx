import { useEffect, useRef, useState } from 'react'

import { Badge, Button } from '@/components/ui'
import { SUPPORT_EMAIL } from '@/features/help/constants'
import { usePermission } from '@/features/workspace/workspace-context'
import { formatMoney } from '@/lib/money/money'
import { AppError } from '@/lib/supabase/errors'
import { cn } from '@/lib/utils/cn'
import type { BillingOverviewRow, BillingPlanRow } from '@/types/database'

import {
  annualSavingOf,
  annualTotalMinor,
  CADENCE_LABELS,
  CADENCE_PHRASES,
  cadencesOffered,
  changeOf,
  CHANGE_LABELS,
  ladderSavingPercent,
  monthlyEquivalentMinor,
  planOf,
  tierOffers,
  type Cadence,
  type TierOffer,
} from '../catalogue'
import { reviewChange } from '../change-review'
import { hasLiveSubscription } from '../domain'
import { useChangePlan } from '../queries'
import { downgradeRefusalCopy } from '../tiers'
import { tierAllowanceText, type VehicleLimitReading } from '../usage'
import { PlanChangeDialog } from './PlanChangeDialog'

/**
 * Choosing a plan: three tiers, and a billing cycle beside them.
 *
 * WHAT THIS REPLACED. Six cards, one per catalogue row, so Starter appeared
 * twice with two prices and nothing on the screen said the two were the same
 * plan billed differently. The tier is the choice; the cycle is a second,
 * smaller choice, and separating them is what makes three cards possible and a
 * comparison between them meaningful.
 *
 * THE BUTTON STILL BRANCHES. An agency with no live subscription goes to
 * Checkout; an agency with one changes tier in place through `change_plan`.
 * Sending a subscribed agency to Checkout is refused by the server, so that
 * path would be an error dressed as a button. What is new is that either way a
 * review is read first.
 *
 * Only an owner is offered a change (`billing.manage`). Everyone else sees the
 * plans, the prices and no control — the plans are not a secret, the action is.
 */

const SUPPORT_MESSAGE = `We can't change this plan automatically right now. Email ${SUPPORT_EMAIL} and we will do it for you.`
const NO_SUBSCRIPTION_MESSAGE =
  'There is no active subscription to change. Choose a plan to subscribe first.'
const GENERIC_MESSAGE = 'The plan could not be changed. Try again.'

/**
 * The sentence for a refused downgrade: the client's wording around the numbers
 * the SERVER compared (effective limit, override included, and the count it
 * read). Without those numbers it shows the server's own message rather than
 * computing figures it cannot verify.
 */
function refusalSentence(error: AppError): string {
  const detail = error.detail
  if (detail && typeof detail['limit'] === 'number' && typeof detail['count'] === 'number') {
    const tier = typeof detail['tier'] === 'string' ? detail['tier'] : ''
    return downgradeRefusalCopy(tier, detail['limit'], detail['count'])
  }
  return error.message
}

/** What the overview looked like when a refusal was shown; a change retires it. */
function basisOf(overview: BillingOverviewRow): string {
  return [overview.plan_key, overview.status, overview.active_vehicles, overview.synced_at].join(
    '|',
  )
}

interface Notice {
  readonly planKey: string
  readonly text: string
  readonly basis: string
}

/** The cycle the agency is already billed on, when the page can tell. */
function currentCadence(overview: BillingOverviewRow): Cadence | null {
  if ((overview.interval_count ?? 1) !== 1) return null
  if (overview.billing_interval === 'month') return 'monthly'
  if (overview.billing_interval === 'year') return 'yearly'
  return null
}

interface CadenceToggleProps {
  cadences: readonly Cadence[]
  chosen: Cadence
  savingPercent: number | null
  onChoose: (cadence: Cadence) => void
}

/**
 * The cycle switch. Same shape, same keys and the same `aria-pressed` contract
 * as the public pricing page's: one pattern for one idea, in both places it
 * appears.
 */
function CadenceToggle({ cadences, chosen, savingPercent, onChoose }: CadenceToggleProps) {
  return (
    <div
      role="group"
      aria-label="Billing cycle"
      className="border-line flex w-fit gap-1 rounded-lg border p-1"
    >
      {cadences.map((cadence) => {
        const isChosen = cadence === chosen
        return (
          <button
            key={cadence}
            type="button"
            aria-pressed={isChosen}
            onClick={() => onChoose(cadence)}
            className={cn(
              'rounded-md px-3 py-1.5 text-[0.8125rem] font-medium transition-colors',
              'focus-visible:outline-brand-500 focus-visible:outline-2 focus-visible:outline-offset-2',
              isChosen ? 'bg-brand-900 text-ink-inverse' : 'text-ink-muted hover:text-ink',
            )}
          >
            {CADENCE_LABELS[cadence]}
            {cadence === 'yearly' && savingPercent !== null ? (
              <span className="ms-1.5 text-[0.75rem] font-semibold">Save {savingPercent}%</span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

interface PlanCardProps {
  offer: TierOffer
  cadence: Cadence
  locale: string
  isCurrent: boolean
  isApplying: boolean
  isBusy: boolean
  isDisabled: boolean
  /** null: no control at all — this member may not change the plan. */
  actionLabel: string | null
  notice: string | null
  onChoose: (plan: BillingPlanRow) => void
}

function PlanCard({
  offer,
  cadence,
  locale,
  isCurrent,
  isApplying,
  isBusy,
  isDisabled,
  actionLabel,
  notice,
  onChoose,
}: PlanCardProps) {
  const plan = planOf(offer, cadence)
  const saving = annualSavingOf(offer)

  return (
    <li
      className={cn(
        'flex min-w-0 flex-col rounded-lg border p-4',
        isCurrent ? 'border-brand-500 bg-brand-50/40' : 'border-line',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[0.9375rem] font-semibold">{offer.tier.label}</p>
          <p className="text-ink-subtle mt-0.5 text-[0.75rem] leading-4">
            Up to {tierAllowanceText(offer.tier)}
          </p>
        </div>
        {isCurrent ? <Badge tone="positive">Current</Badge> : null}
        {isApplying ? <Badge tone="neutral">Applying</Badge> : null}
      </div>

      {plan === null ? (
        <p className="text-ink-muted mt-4 text-[0.8125rem] leading-5">
          Not sold {cadence === 'yearly' ? 'yearly' : 'monthly'}.
        </p>
      ) : (
        <>
          <p className="mt-4">
            <span data-numeric="" className="text-[1.25rem] font-semibold tabular-nums">
              {formatMoney(plan.amount_minor, plan.currency, { locale })}
            </span>{' '}
            <span className="text-ink-subtle text-[0.75rem]">{CADENCE_PHRASES[cadence]}</span>
          </p>

          {/*
            The same money said the other way, so the two cycles can be
            compared without arithmetic. The monthly equivalent of a yearly
            price does not divide exactly, and "about" is not decoration.
          */}
          {cadence === 'yearly' ? (
            <p className="text-ink-muted mt-1 text-[0.75rem] leading-4">
              About{' '}
              <span data-numeric="" className="tabular-nums">
                {formatMoney(monthlyEquivalentMinor(plan), plan.currency, { locale })}
              </span>{' '}
              a month
              {saving ? (
                <>
                  {' · saves '}
                  <span data-numeric="" className="tabular-nums">
                    {formatMoney(saving.amountMinor, saving.currency, { locale })}
                  </span>{' '}
                  a year
                </>
              ) : null}
            </p>
          ) : (
            <p className="text-ink-muted mt-1 text-[0.75rem] leading-4">
              <span data-numeric="" className="tabular-nums">
                {formatMoney(annualTotalMinor(plan), plan.currency, { locale })}
              </span>{' '}
              a year at this rate
            </p>
          )}

          <p className="text-ink-subtle mt-3 text-[0.75rem] leading-4">
            {offer.tier.publicBooking
              ? 'Includes a public booking page.'
              : 'No public booking page.'}
          </p>

          {actionLabel !== null ? (
            <Button
              className="mt-4"
              variant={isCurrent ? 'secondary' : 'primary'}
              disabled={isCurrent || isDisabled}
              isLoading={isBusy}
              onClick={() => onChoose(plan)}
            >
              {actionLabel}
            </Button>
          ) : null}
        </>
      )}

      {notice ? (
        <p role="status" className="text-ink-muted mt-3 text-[0.8125rem] leading-5">
          {notice}
        </p>
      ) : null}
    </li>
  )
}

export interface PlanPickerProps {
  plans: readonly BillingPlanRow[]
  overview: BillingOverviewRow
  /** The server's fleet reading, for the capacity line in the review. */
  vehicleLimit: VehicleLimitReading | undefined
  locale: string
  /** The plan Checkout is being started for, if any. */
  checkoutBusyKey: string | null
  /** Checkout, for an agency with no live subscription. */
  onCheckout: (planKey: string) => void
}

export function PlanPicker({
  plans,
  overview,
  vehicleLimit,
  locale,
  checkoutBusyKey,
  onCheckout,
}: PlanPickerProps) {
  const canManageBilling = usePermission('billing.manage')
  const changePlan = useChangePlan()
  const isSubscribed = hasLiveSubscription(overview)

  const [cadence, setCadence] = useState<Cadence | null>(null)
  const [changingKey, setChangingKey] = useState<string | null>(null)
  const [requestedKey, setRequestedKey] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [reviewing, setReviewing] = useState<BillingPlanRow | null>(null)

  /*
   * The overview as of the latest render. A refusal is stamped with THIS, read
   * when the error arrives, not with the overview of the render in which the
   * button was clicked: if the page refetched while the request was in flight,
   * a stamp from the click would never match the live overview and the refusal
   * would be hidden for good.
   */
  const latestOverview = useRef(overview)
  useEffect(() => {
    latestOverview.current = overview
  }, [overview])

  const offers = tierOffers(plans)
  const cadences = cadencesOffered(offers)
  const fallback = currentCadence(overview) ?? 'monthly'
  const chosen =
    cadence !== null && cadences.includes(cadence)
      ? cadence
      : (cadences.find((candidate) => candidate === fallback) ?? cadences[0] ?? 'monthly')

  /*
   * The change was accepted but the projection (written by the webhook) still
   * names the old plan. Derived on every render, so it clears by itself the
   * moment the row catches up.
   */
  const isApplying = requestedKey !== null && overview.plan_key !== requestedKey

  const start = (plan: BillingPlanRow) => {
    setNotice(null)
    setReviewing(plan)
  }

  const confirm = () => {
    const plan = reviewing
    if (!plan) return

    if (!isSubscribed) {
      setReviewing(null)
      onCheckout(plan.plan_key)
      return
    }

    setRequestedKey(null)
    setChangingKey(plan.plan_key)
    changePlan.mutate(plan.plan_key, {
      onSuccess: () => {
        setRequestedKey(plan.plan_key)
        setReviewing(null)
      },
      onError: (error) => {
        const code = error instanceof AppError ? error.code : undefined
        const text =
          error instanceof AppError && code === 'over_target_limit'
            ? refusalSentence(error)
            : code === 'plan_change_unavailable'
              ? SUPPORT_MESSAGE
              : code === 'no_subscription'
                ? NO_SUBSCRIPTION_MESSAGE
                : GENERIC_MESSAGE
        setNotice({ planKey: plan.plan_key, text, basis: basisOf(latestOverview.current) })
        /*
         * The refusal belongs beside the plan it is about, not inside a dialog
         * that is about to be dismissed — and the card is where it stays
         * readable while the owner decides what to do about the fleet.
         */
        setReviewing(null)
      },
      onSettled: () => setChangingKey(null),
    })
  }

  return (
    <>
      {isApplying ? (
        <p role="status" className="text-ink-muted mb-3 text-[0.8125rem] leading-5">
          Your change is being applied. This page updates as soon as our payment provider confirms
          it. If it does not, use Refresh billing status.
        </p>
      ) : null}

      {cadences.length > 1 ? (
        <div className="mb-4">
          <CadenceToggle
            cadences={cadences}
            chosen={chosen}
            savingPercent={ladderSavingPercent(offers)}
            onChoose={setCadence}
          />
        </div>
      ) : null}

      <ul
        className={cn(
          'grid grid-cols-1 gap-3 sm:grid-cols-2',
          offers.length >= 3 ? 'lg:grid-cols-3' : null,
        )}
      >
        {offers.map((offer) => {
          const plan = planOf(offer, chosen)
          const isCurrent = plan !== null && plan.is_current && !isApplying
          const isBusy =
            plan !== null &&
            (isSubscribed ? changingKey === plan.plan_key : checkoutBusyKey === plan.plan_key)
          const change = plan === null ? null : changeOf(overview.plan_key, plan.plan_key)

          return (
            <PlanCard
              key={offer.tier.key}
              offer={offer}
              cadence={chosen}
              locale={locale}
              isCurrent={isCurrent}
              isApplying={isApplying && plan !== null && plan.plan_key === requestedKey}
              isBusy={isBusy}
              isDisabled={isBusy || changingKey !== null || isApplying}
              actionLabel={
                change === null
                  ? null
                  : isSubscribed
                    ? canManageBilling
                      ? isCurrent
                        ? CHANGE_LABELS.current
                        : CHANGE_LABELS[change]
                      : null
                    : isCurrent
                      ? CHANGE_LABELS.current
                      : 'Choose plan'
              }
              notice={
                plan !== null &&
                notice?.planKey === plan.plan_key &&
                notice.basis === basisOf(overview)
                  ? notice.text
                  : null
              }
              onChoose={start}
            />
          )
        })}
      </ul>

      {reviewing ? (
        <PlanChangeDialog
          open
          onOpenChange={(open) => {
            if (!open) setReviewing(null)
          }}
          review={reviewChange(overview, reviewing, vehicleLimit)}
          locale={locale}
          mode={isSubscribed ? 'change' : 'checkout'}
          isPending={changingKey !== null || checkoutBusyKey !== null}
          onConfirm={confirm}
        />
      ) : null}
    </>
  )
}
