// @vitest-environment node
/**
 * Reconciliation can no longer report a success it did not have.
 *
 * THE DEFECT THIS FILE EXISTS FOR. The reconcile loop lived in the Deno entry
 * point and read
 *
 *     const { data: outcome } = await service.schema('app').rpc(
 *       'billing_apply_subscription', { ... })
 *     if (outcome === 'applied') applied += 1
 *
 * — `error` was never destructured. supabase-js returns a failure as a value
 * rather than throwing, so every failed write left `outcome` undefined, the
 * counter at zero, and the action answering
 *
 *     HTTP 200  { ok: true, state: 'reconciled', applied: 0 }
 *
 * The owner, or the support engineer reconciling after a missed webhook, was
 * told the agency had been refreshed and that there was nothing to apply. And
 * the call was addressed to the `app` schema, which PostgREST does not expose,
 * so until 20261230100000 it failed EVERY time: the action was a guaranteed
 * false success. The wrappers alone would have made it a rare one, which is
 * worse, because nobody rechecks a path that usually works.
 *
 * Every test below drives the real `reconcileSubscriptions` through a fake
 * `rpc` port with supabase-js's exact answer shape — `{ data, error }`, never a
 * rejection — because a port that threw would pass whether or not the error was
 * ever read, and that is the whole bug.
 */
import { describe, expect, it } from 'vitest'

import {
  applySubscriptionParams,
  reconcileSubscriptions,
  type ReconcileRpc,
  type RpcOutcome,
} from '../_shared/billing-reconcile.ts'
import type { StripeSubscription } from '../_shared/billing-domain.ts'

const ORGANIZATION = '11111111-1111-4111-8111-111111111111'
const ACTOR = '22222222-2222-4222-8222-222222222222'
const READ_AT = '2026-12-19T10:00:00.000Z'

/** A subscription Stripe would list, complete enough for normalizeSubscription. */
function subscription(id: string, overrides: Partial<StripeSubscription> = {}): StripeSubscription {
  return {
    id,
    customer: 'cus_live',
    status: 'active',
    items: {
      data: [
        {
          id: `si_${id}`,
          quantity: 1,
          current_period_start: 1_766_000_000,
          current_period_end: 1_768_000_000,
          price: {
            id: 'price_pro_monthly',
            currency: 'eur',
            unit_amount: 4900,
            recurring: { interval: 'month', interval_count: 1 },
          },
        },
      ],
    },
    ...overrides,
  }
}

interface Call {
  readonly fn: string
  readonly params: Readonly<Record<string, unknown>>
}

/** Answers each call in turn; records every one of them. */
function recordingRpc(answers: readonly RpcOutcome[]): {
  readonly rpc: ReconcileRpc
  readonly calls: Call[]
} {
  const calls: Call[] = []
  let index = 0
  const rpc: ReconcileRpc = async (fn, params) => {
    calls.push({ fn, params })
    const answer = answers[index] ?? { data: 'applied', error: null }
    index += 1
    return await Promise.resolve(answer)
  }
  return { rpc, calls }
}

const applied: RpcOutcome = { data: 'applied', error: null }
const noteOk: RpcOutcome = { data: null, error: null }

describe('a failed projection write is never counted as nothing to do', () => {
  it('raises instead of answering a reconciliation of zero', async () => {
    /*
     * THE REGRESSION. This is the exact shape PostgREST returned for the
     * unexposed schema: data null, an error object, no rejection. Before the
     * fix the loop read only `data`, counted nothing, and the action returned
     * HTTP 200 with applied: 0.
     */
    const { rpc, calls } = recordingRpc([
      { data: null, error: { message: 'PGRST106 Invalid schema: app' } },
    ])

    await expect(
      reconcileSubscriptions(rpc, {
        organizationId: ORGANIZATION,
        actorUserId: ACTOR,
        subscriptions: [subscription('sub_a')],
        readAt: READ_AT,
      }),
    ).rejects.toThrow('apply_failed')

    // It stopped AT the failure: no note was written claiming a refresh that
    // did not happen.
    expect(calls.map((c) => c.fn)).toEqual(['billing_apply_subscription'])
  })

  it('raises on a later subscription even when earlier ones applied', async () => {
    // A partial failure is still a failed reconciliation: the caller cannot be
    // told "one applied" when the second write was refused.
    const { rpc, calls } = recordingRpc([applied, { data: null, error: { message: 'deadlock' } }])

    await expect(
      reconcileSubscriptions(rpc, {
        organizationId: ORGANIZATION,
        actorUserId: ACTOR,
        subscriptions: [subscription('sub_a'), subscription('sub_b')],
        readAt: READ_AT,
      }),
    ).rejects.toThrow('apply_failed')

    expect(calls).toHaveLength(2)
    expect(calls.every((c) => c.fn === 'billing_apply_subscription')).toBe(true)
  })

  it('raises when the history note cannot be written', async () => {
    /*
     * The note is the only record that anybody reconciled this agency. Answering
     * 200 without it would leave support reading a history saying the refresh
     * never happened — and it was a bare `await` with no destructuring at all.
     */
    const { rpc } = recordingRpc([applied, { data: null, error: { message: 'note refused' } }])

    await expect(
      reconcileSubscriptions(rpc, {
        organizationId: ORGANIZATION,
        actorUserId: ACTOR,
        subscriptions: [subscription('sub_a')],
        readAt: READ_AT,
      }),
    ).rejects.toThrow('note_failed')
  })
})

describe('a real reconciliation still reports exactly what it changed', () => {
  it('counts only the subscriptions the projection actually applied', async () => {
    // 'stale', 'unknown_customer' and 'anomaly' are real answers, not failures,
    // and they are not changes. Only 'applied' is counted, as before.
    const { rpc, calls } = recordingRpc([
      applied,
      { data: 'stale', error: null },
      { data: 'unknown_customer', error: null },
      { data: 'anomaly', error: null },
      noteOk,
    ])

    const count = await reconcileSubscriptions(rpc, {
      organizationId: ORGANIZATION,
      actorUserId: ACTOR,
      subscriptions: ['sub_a', 'sub_b', 'sub_c', 'sub_d'].map((id) => subscription(id)),
      readAt: READ_AT,
    })

    expect(count).toBe(1)
    expect(calls.at(-1)!.fn).toBe('billing_note_event')
  })

  it('skips a subscription it cannot normalize without failing the run', async () => {
    // No customer, no items, or a status we do not recognise: skipped exactly as
    // it always was. That is not an error and must not become one.
    const { rpc, calls } = recordingRpc([applied, noteOk])

    const count = await reconcileSubscriptions(rpc, {
      organizationId: ORGANIZATION,
      actorUserId: ACTOR,
      subscriptions: [
        subscription('sub_broken', { customer: undefined }),
        subscription('sub_good'),
        subscription('sub_unknown_status', { status: 'not_a_status' }),
      ],
      readAt: READ_AT,
    })

    expect(count).toBe(1)
    expect(calls.map((c) => c.fn)).toEqual(['billing_apply_subscription', 'billing_note_event'])
  })

  it('writes the note against the agency and the person who asked', async () => {
    const { rpc, calls } = recordingRpc([noteOk])

    await reconcileSubscriptions(rpc, {
      organizationId: ORGANIZATION,
      actorUserId: ACTOR,
      subscriptions: [],
      readAt: READ_AT,
    })

    expect(calls).toEqual([
      {
        fn: 'billing_note_event',
        params: {
          p_organization_id: ORGANIZATION,
          p_kind: 'reconciled',
          p_summary: 'Billing was refreshed from our payment provider.',
          p_actor_user_id: ACTOR,
          p_stripe_object_id: null,
        },
      },
    ])
  })

  it('calls the function by its bare name, so PostgREST finds it in public', async () => {
    /*
     * The wrappers are in `public`; `app` is not exposed. The names here carry
     * no schema, and the entry point no longer calls `.schema('app')`, so the
     * call resolves against the exposed schema.
     */
    const { rpc, calls } = recordingRpc([applied, noteOk])

    await reconcileSubscriptions(rpc, {
      organizationId: ORGANIZATION,
      actorUserId: ACTOR,
      subscriptions: [subscription('sub_a')],
      readAt: READ_AT,
    })

    expect(calls.map((c) => c.fn)).toEqual(['billing_apply_subscription', 'billing_note_event'])
    for (const call of calls) expect(call.fn).not.toContain('.')
  })
})

describe('the twenty columns the projection holds', () => {
  it('stamps the read instant it was given, and no event id', () => {
    /*
     * `p_event_at` is the clock taken BEFORE the Stripe read: the projection
     * refuses anything older than what produced its current contents, so a
     * clock taken after would judge webhooks generated during the read stale
     * and drop them for good. `p_event_id` is null because a reconciliation is
     * not a webhook event and must stay out of that ledger's idempotency.
     */
    const params = applySubscriptionParams(
      {
        stripeSubscriptionId: 'sub_a',
        stripeCustomerId: 'cus_live',
        mode: 'test',
        status: 'active',
        stripePriceId: 'price_pro_monthly',
        currency: 'eur',
        amountMinor: 4900,
        interval: 'month',
        intervalCount: 1,
        quantity: 1,
        currentPeriodStart: '2026-12-01T00:00:00.000Z',
        currentPeriodEnd: '2027-01-01T00:00:00.000Z',
        cancelAtPeriodEnd: false,
        cancelAt: null,
        canceledAt: null,
        endedAt: null,
        trialStart: null,
        trialEnd: null,
      },
      READ_AT,
    )

    expect(params.p_event_at).toBe(READ_AT)
    expect(params.p_event_id).toBeNull()
    expect(params.p_stripe_subscription_id).toBe('sub_a')
    expect(params.p_stripe_customer_id).toBe('cus_live')
    // The function takes twenty arguments; all twenty are named here.
    expect(Object.keys(params)).toHaveLength(20)
  })
})
