import { useId, useState } from 'react'

import { ErrorState } from '@/components/feedback/ErrorState'
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  Skeleton,
  useToast,
} from '@/components/ui'
import { catalogueLimitations, tierOffers } from '@/features/billing/catalogue'
import {
  canChoosePlan,
  canOpenPortal,
  hasLiveSubscription,
  presentationOf,
} from '@/features/billing/domain'
import { BillingActivityCard } from '@/features/billing/components/BillingActivityCard'
import { BillingDocumentsCard } from '@/features/billing/components/BillingDocumentsCard'
import { MonetizationPreview } from '@/features/billing/components/MonetizationPreview'
import { PlanComparison } from '@/features/billing/components/PlanComparison'
import { PlanPicker } from '@/features/billing/components/PlanPicker'
import { SubscriptionCard } from '@/features/billing/components/SubscriptionCard'
import { UsageCard } from '@/features/billing/components/UsageCard'
import {
  useBillingHistory,
  useBillingOverview,
  useBillingPlatform,
  useBillingPlans,
  useOpenPortal,
  useReconcileBilling,
  useStartCheckout,
} from '@/features/billing/queries'
import { tierKeyOfPlan } from '@/features/billing/tiers'
import { useVehicleLimit } from '@/features/vehicles/queries'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import type { BillingOverviewRow } from '@/types/database'
import { getAppName } from '@/lib/config/env'

/**
 * Billing — what this agency pays to use Pevvy.
 *
 * Owner-only, and enforced in the database rather than by this file: an
 * administrator who types the URL is refused by `billing_overview`, not by a
 * missing menu entry.
 *
 * WHAT THE PAGE IS, IN ORDER. The subscription this agency has; what that
 * subscription allows against what the agency is using; the plans it could
 * have; how those plans compare; where the invoices are; and the record of what
 * has happened. Each is one card, and each answers a question an owner actually
 * arrives with. The page before this one interleaved them and listed the plans
 * six times, once per catalogue row — the same three tiers twice over, because
 * each is sold monthly and yearly.
 *
 * WHAT IT NEVER DOES. It never reads a subscription's state from a redirect. A
 * return from Checkout says "confirming" and then reads the projection, which
 * moves only when a verified Stripe event or a deliberate server read says so.
 * And it never changes a plan on one click: the change is reviewed first, and
 * the server re-checks every entitlement that review described.
 */

export function BillingPage() {
  const organization = useOrganization()
  const toast = useToast()
  /*
   * Whether this agency may start a subscription AT ALL. Role is already
   * decided by the route, so the only thing this adds here is closure: an
   * agency that has asked to close must not buy a subscription, because the
   * purge refuses while one is live and the agency would never be deleted.
   * The server refuses it too — see closureCheckoutRefusal — and that is the
   * half that holds; this one stops the offer being made.
   */
  const maySubscribe = usePermission('billing.manage')

  /*
   * One token per mount. Every click of Choose plan therefore shares a single
   * idempotency key at the server, so two clicks — or two tabs opened from this
   * page — cannot produce two Stripe sessions.
   */
  const attempt = useId()
  const [chosen, setChosen] = useState<string | null>(null)

  const platform = useBillingPlatform()
  const overview = useBillingOverview()
  const plans = useBillingPlans(overview.data?.platform_configured === true)
  const history = useBillingHistory(overview.data?.stripe_configured === true)
  /*
   * The fleet against the ceiling the database would enforce, from the same
   * function it enforces with. Shared with the Vehicles page under the fleet
   * keys, which is also why a change made here refreshes the counter there.
   */
  const vehicleLimit = useVehicleLimit()

  const checkout = useStartCheckout(attempt)
  const portal = useOpenPortal()
  const reconcile = useReconcileBilling()

  if (overview.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Agency"
          title="Billing"
          description={`Your ${getAppName()} subscription.`}
        />
        <ErrorState
          error={overview.error}
          title="Billing could not be loaded"
          onRetry={() => void overview.refetch()}
        />
      </div>
    )
  }

  if (overview.isPending || !overview.data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Agency"
          title="Billing"
          description={`Your ${getAppName()} subscription.`}
        />
        <Card>
          <CardBody className="space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
            <Skeleton className="h-4 w-52" />
          </CardBody>
        </Card>
      </div>
    )
  }

  const data: BillingOverviewRow = overview.data
  const presentation = presentationOf(data)
  const locale = organization.locale
  const timeZone = organization.time_zone
  const isShowcase =
    presentation === 'platform_unconfigured' || presentation === 'catalogue_unconfigured'

  const openPortal = () =>
    portal.mutate(undefined, {
      onError: (error) => toast.error('Billing portal unavailable', error.message),
    })

  const refresh = () =>
    reconcile.mutate(undefined, {
      onSuccess: () => toast.success('Billing refreshed'),
      onError: (error) => toast.error('Could not refresh billing', error.message),
    })

  const choose = (planKey: string) => {
    setChosen(planKey)
    checkout.mutate(planKey, {
      onError: (error) => toast.error('Checkout could not be started', error.message),
      onSettled: () => setChosen(null),
    })
  }

  const offers = plans.data ? tierOffers(plans.data) : []
  const canPickPlan = canChoosePlan(data) || hasLiveSubscription(data)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agency"
        title="Billing"
        description={
          /*
           * Two audiences, two sentences. With a payment account connected this
           * page is an agency's subscription; without one it is a decision about
           * whether to sell the product, and the subtitle says which it is.
           */
          isShowcase
            ? `Turn ${getAppName()} into a subscription SaaS.`
            : `Your ${getAppName()} subscription for ${organization.name}.`
        }
        actions={
          canOpenPortal(data) ? (
            <Button variant="secondary" isLoading={portal.isPending} onClick={openPortal}>
              Manage billing
            </Button>
          ) : undefined
        }
      />

      {/*
        No payment account connected: the free build, and how to monetize it.
        The underlying truth is unchanged — no Stripe customer, no subscription
        and no enforcement — and an owner deciding whether to sell this software
        is better served by example pricing than by a report that a secret is
        absent, which they could not act on anyway.
      */}
      {isShowcase ? <MonetizationPreview locale={locale} /> : null}

      {/* Confirming a Checkout. The one state that must never read as subscribed. */}
      {presentation === 'synchronizing' ? (
        <Alert tone="info" title="Confirming your subscription">
          We are waiting for our payment provider to confirm it. This usually takes a few seconds.
          Nothing is active until it does.
        </Alert>
      ) : null}

      {!isShowcase ? (
        <>
          <SubscriptionCard overview={data} locale={locale} timeZone={timeZone} />
          <UsageCard overview={data} vehicleLimit={vehicleLimit.data ?? undefined} />
        </>
      ) : null}

      {/* Plan selection, only when there is genuinely something to choose. */}
      {canPickPlan ? (
        <Card>
          <CardHeader
            title={hasLiveSubscription(data) ? 'Change plan' : 'Choose a plan'}
            description={`Payment is handled by our payment provider. ${getAppName()} never sees your card.`}
          />
          <CardBody>
            {!maySubscribe ? (
              <p className="text-ink-muted text-[0.8125rem] leading-5">
                This agency has been set to close, so a new subscription cannot be started. An owner
                or administrator can restore it from Settings first.
              </p>
            ) : plans.isError ? (
              <ErrorState
                error={plans.error}
                title="Plans could not be loaded"
                onRetry={() => void plans.refetch()}
              />
            ) : plans.isPending ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Skeleton className="h-48 w-full" />
                <Skeleton className="h-48 w-full" />
                <Skeleton className="h-48 w-full" />
              </div>
            ) : plans.data.length === 0 ? (
              <p className="text-ink-muted text-[0.8125rem]">
                No plans are available for this deployment yet.
              </p>
            ) : (
              <PlanPicker
                plans={plans.data}
                overview={data}
                vehicleLimit={vehicleLimit.data ?? undefined}
                locale={locale}
                checkoutBusyKey={checkout.isPending ? chosen : null}
                onCheckout={choose}
              />
            )}
          </CardBody>
        </Card>
      ) : null}

      {canPickPlan && offers.length > 0 ? (
        <PlanComparison
          offers={offers}
          locale={locale}
          currentTierKey={data.plan_key ? tierKeyOfPlan(data.plan_key) : null}
          limitations={catalogueLimitations(plans.data ?? [])}
        />
      ) : null}

      {canOpenPortal(data) ? (
        <BillingDocumentsCard isPending={portal.isPending} onOpen={openPortal} />
      ) : null}

      {data.stripe_configured ? (
        <BillingActivityCard
          events={history.data ?? []}
          locale={locale}
          timeZone={timeZone}
          onRefresh={refresh}
          isRefreshing={reconcile.isPending}
        />
      ) : null}

      {/*
        A configuration problem the server reported, and only one that is worth an
        owner's attention: a deployment with no Stripe account is the ordinary
        free build and is already explained above. This line is for the case where
        Stripe IS configured and something about it is wrong.
      */}
      {!isShowcase && platform.data?.state === 'billing_not_configured' && platform.data.message ? (
        <p className="text-ink-subtle text-[0.75rem]">{platform.data.message}</p>
      ) : null}
    </div>
  )
}
