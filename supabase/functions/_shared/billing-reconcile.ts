/**
 * Reconciliation: applying what Stripe says, and saying so only if it happened.
 *
 * WHY THIS IS NOT IN THE ENTRY POINT ANY MORE. It was, and it reported a
 * success it had not had. The loop read
 *
 *     const { data: outcome } = await service.schema('app').rpc(
 *       'billing_apply_subscription', { ... })
 *     if (outcome === 'applied') applied += 1
 *
 * -- `error` was never destructured. supabase-js returns a failure as a value
 * rather than throwing, so a refused or unreachable call left `outcome`
 * undefined, the counter at zero, and the function answering
 *
 *     HTTP 200  { ok: true, state: 'reconciled', applied: 0 }
 *
 * An owner, or a support engineer reconciling after a missed webhook, was told
 * the agency had been refreshed and that there was simply nothing to apply. The
 * two cases -- "Stripe and the projection already agree" and "every write
 * failed" -- were indistinguishable from outside, and the second is the one
 * reconciliation exists for.
 *
 * It was reached through `app`, which PostgREST does not expose, so until
 * 20261230100000 added the public wrappers EVERY call in this path failed that
 * way. The schema fix alone would not have been enough: it would have made the
 * false success rare instead of certain, which is worse, because nobody looks
 * at a path that usually works.
 *
 * A Deno entry point is in no tsconfig and no test can reach it, so the rule
 * lives here, where it is checked. This module holds no client and no
 * credential: the caller passes an `rpc` port with supabase-js's shape, and
 * every failure of it is raised rather than counted as nothing to do.
 */

import {
  normalizeSubscription,
  type NormalizedSubscription,
  type StripeSubscription,
} from './billing-domain.ts'

/** supabase-js's answer shape: a failed call RETURNS an error, it does not throw. */
export interface RpcOutcome {
  readonly data: unknown
  readonly error: { readonly message?: string } | null
}

/** One PostgREST function call. The caller binds it to a service-role client. */
export type ReconcileRpc = (
  fn: string,
  params: Readonly<Record<string, unknown>>,
) => Promise<RpcOutcome>

export interface ReconcileInput {
  readonly organizationId: string
  /** Who asked, for the billing history. */
  readonly actorUserId: string | null
  /** Everything Stripe listed for this customer. Unusable entries are skipped. */
  readonly subscriptions: readonly StripeSubscription[]
  /**
   * Stamped BEFORE the Stripe read, by the caller.
   *
   * The projection refuses anything older than what produced its current
   * contents. A clock taken after the read would be newer than any webhook
   * generated DURING the read, so those events would arrive, be judged stale,
   * and be dropped for good.
   */
  readonly readAt: string
}

/** The twenty columns the projection holds, named as the function expects them. */
export function applySubscriptionParams(
  value: NormalizedSubscription,
  readAt: string,
): Record<string, unknown> {
  return {
    p_stripe_subscription_id: value.stripeSubscriptionId,
    p_stripe_customer_id: value.stripeCustomerId,
    p_mode: value.mode,
    p_status: value.status,
    p_stripe_price_id: value.stripePriceId,
    p_currency: value.currency,
    p_amount_minor: value.amountMinor,
    p_interval: value.interval,
    p_interval_count: value.intervalCount,
    p_quantity: value.quantity,
    p_current_period_start: value.currentPeriodStart,
    p_current_period_end: value.currentPeriodEnd,
    p_cancel_at_period_end: value.cancelAtPeriodEnd,
    p_cancel_at: value.cancelAt,
    p_canceled_at: value.canceledAt,
    p_ended_at: value.endedAt,
    p_trial_start: value.trialStart,
    p_trial_end: value.trialEnd,
    p_event_at: readAt,
    // Reconciliation is not an event. Null keeps it out of the webhook ledger's
    // idempotency, exactly as before.
    p_event_id: null,
  }
}

/**
 * Applies every usable subscription and records that the refresh happened.
 *
 * Returns how many the projection actually CHANGED -- 'stale',
 * 'unknown_customer' and 'anomaly' are real answers and are not counted, which
 * is why a zero is only meaningful once a failure can no longer produce one.
 *
 * THROWS on any failed call. The billing function's outer handler turns that
 * into `billing_unavailable` and HTTP 500, which is what a reconciliation that
 * did not reconcile should look like.
 */
export async function reconcileSubscriptions(
  rpc: ReconcileRpc,
  input: ReconcileInput,
): Promise<number> {
  let applied = 0

  for (const subscription of input.subscriptions) {
    const normalized = normalizeSubscription(subscription)
    // Not an error: a subscription with no customer, no items or a status we do
    // not recognise is skipped exactly as it always was.
    if (!normalized.ok) continue

    const { data, error } = await rpc(
      'billing_apply_subscription',
      applySubscriptionParams(normalized.value, input.readAt),
    )
    if (error) throw new Error('apply_failed')
    if (data === 'applied') applied += 1
  }

  /*
   * The note is the evidence that somebody reconciled this agency, and it is
   * the only record of it. A failed note is a failed reconciliation: answering
   * 200 without it would leave support reading a history that says the refresh
   * never happened.
   */
  const { error } = await rpc('billing_note_event', {
    p_organization_id: input.organizationId,
    p_kind: 'reconciled',
    p_summary: 'Billing was refreshed from our payment provider.',
    p_actor_user_id: input.actorUserId,
    p_stripe_object_id: null,
  })
  if (error) throw new Error('note_failed')

  return applied
}
