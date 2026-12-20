/**
 * The SaaS billing boundary.
 *
 * Four things need a server, and only four are here:
 *
 *   1. The Stripe secret key, which cannot be in a browser bundle.
 *   2. The application's own origin, which cannot be taken from a request —
 *      honouring a client-supplied Host or return target would turn a Checkout
 *      return into an open redirect.
 *   3. Turning a plan KEY into a Stripe PRICE. The browser never names a price;
 *      if it could, it could subscribe an agency to any price in our account.
 *   4. Reading Stripe on the caller's behalf, from a credential the caller does
 *      not hold.
 *
 * Everything else — who may see billing, who may act on it, what the projection
 * says, how ordering and idempotency work — is in the database, in
 * 20260823100000_billing_model.sql, and this function cannot weaken any of it.
 *
 * AUTHORIZATION. Every action establishes the caller from their own JWT, then
 * checks their role through a client carrying THEIR token, so row-level
 * security applies exactly as it does to a browser. Only after that is a
 * service-role client constructed, and it is never handed an identifier the
 * caller supplied and this function has not already checked.
 *
 * THIS DEPLOYMENT IS NOT CONFIGURED. Every action therefore answers
 * `billing_not_configured` before any Stripe request is attempted. That is a
 * deliberate, named state — not an outage, not an error, and not something the
 * rest of the product ever sees.
 *
 * NOTHING HERE LOGS A KEY, A SIGNATURE, A CHECKOUT URL, A CUSTOMER IDENTIFIER
 * OR A REQUEST BODY.
 *
 * THE DATABASE CALLS GO THROUGH `public`, NOT `app`. Every one of them used to
 * read `service.schema('app').rpc(...)`, and PostgREST exposes only `public`:
 *
 *     PGRST106  Invalid schema: app
 *     hint:     Only the following schemas are exposed: public
 *
 * so every one of them failed, exactly as `public-booking` did before
 * 20261229100000. `app` is private and stays private -- 68 of its functions are
 * granted to `authenticated`, and exposing the schema would make each of them a
 * directly callable endpoint. 20261230100000 adds thin wrappers in `public`
 * instead: service_role only, invoker rights, delegating to the same `app`
 * functions with the same boundary. Nothing here gained any privilege; it
 * simply calls through a door PostgREST can see.
 */

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

import {
  checkoutIdempotencyKey,
  checkoutSessionParams,
  closureCheckoutRefusal,
  customerIdempotencyKey,
  isLiveStatus,
  type ClosureState,
  type StripeSubscription,
  type SubscriptionStatus,
} from '../_shared/billing-domain.ts'
import { openPortalSession } from '../_shared/billing-portal.ts'
import { refreshCatalogue } from '../_shared/billing-catalogue.ts'
import {
  describePlansWithoutLimit,
  plansWithoutLimit,
  type LimitReportStore,
} from '../_shared/billing-limit-report.ts'
import { changePlan, planChangeNote, type PlanChangeStore } from '../_shared/billing-plan-change.ts'
import { reconcileSubscriptions } from '../_shared/billing-reconcile.ts'
import { StripeApiError, StripeClient } from '../_shared/stripe-api.ts'
import { describeConfigProblem, resolveBillingConfig } from '../_shared/stripe-config.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  // Billing responses can carry a Checkout or Portal URL, which is a bearer
  // capability for one customer's billing. It must not travel in a Referer.
  'Referrer-Policy': 'no-referrer',
}

type Role = 'owner' | 'admin' | 'manager' | 'staff'

/**
 * The statuses that mean an agency has already been a customer, and has
 * therefore already had whatever trial it was going to get.
 *
 * `incomplete` and `incomplete_expired` are absent on purpose: they are
 * checkouts that never took a payment. An owner whose first card was declined
 * has not had a trial, and charging them full price on the second attempt would
 * punish them for a bank's decision.
 *
 * `canceled` IS present. Cancelling is not a way to renew the free fortnight.
 */
const TRIAL_SPENT_BY: readonly SubscriptionStatus[] = [
  'trialing',
  'active',
  'past_due',
  'unpaid',
  'paused',
  'canceled',
]

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function failure(
  category: string,
  message: string,
  status = 400,
  detail?: Readonly<Record<string, unknown>>,
): Response {
  return json(
    {
      ok: false,
      error: detail === undefined ? { category, message } : { category, message, detail },
    },
    status,
  )
}

function serviceClient(url: string, key: string): SupabaseClient {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

/** The caller's role in one agency, read under their own row-level security. */
async function roleIn(
  asUser: SupabaseClient,
  organizationId: string,
  userId: string,
): Promise<Role | null> {
  const { data } = await asUser
    .from('organization_members')
    .select('role')
    .eq('organization_id', organizationId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle()

  return (data?.role as Role | undefined) ?? null
}

/**
 * Tells the database what the server found when it looked for its credentials.
 *
 * The database cannot read an environment variable, and the browser must never
 * be the authority on whether billing is live — so this is the one path by which
 * `billing_platform_state` ever changes.
 *
 * BEST EFFORT, AND SAID SO. The error was previously not destructured at all,
 * so a failed write was indistinguishable from a successful one. It is now
 * logged as a category. It is deliberately NOT thrown:
 *
 *   - the not-configured branch calls this OUTSIDE the request's try/catch, and
 *     a throw there would escape the handler's own error contract;
 *   - `openPortalSession` passes this as its reporter and already wraps it in
 *     `safeReport`, because reporting must never be the reason a customer
 *     cannot fix their card;
 *   - every caller returns the truth in its RESPONSE regardless. This row is
 *     the copy other screens read, not the answer to the request in hand.
 *
 * Which is the same ruling `missingLimitSentence` below makes, for the same
 * reason, and it is why a failure here is now visible in the function log
 * rather than nowhere at all.
 */
async function reportPlatformState(
  service: SupabaseClient,
  configured: boolean,
  mode: 'test' | 'live' | null,
  reason: string,
): Promise<void> {
  const { error } = await service.rpc('billing_report_platform_state', {
    p_configured: configured,
    p_mode: mode,
    p_reason: reason,
  })
  // The category only: `reason` can name a configuration problem, and the
  // database message can echo the statement.
  if (error) console.error('billing: the platform state could not be recorded')
}

/** The two lists the missing-limit report compares, read with the service role. */
function limitReportStore(service: SupabaseClient, mode: 'test' | 'live'): LimitReportStore {
  return {
    async activePlanKeys() {
      const { data, error } = await service
        .from('billing_plans')
        .select('plan_key')
        .eq('is_active', true)
        .eq('mode', mode)
      if (error) throw new Error('catalogue unreadable')
      return (data ?? []).map((row) => row.plan_key as string)
    },
    async authoredLimitKeys() {
      const { data, error } = await service.from('plan_vehicle_limits').select('plan_key')
      if (error) throw new Error('plan limits unreadable')
      return (data ?? []).map((row) => row.plan_key as string)
    },
  }
}

/**
 * A sentence for the operator when a sold plan has no authored vehicle limit, else null.
 *
 * Best effort: a report must never take the Billing page or a plan change down,
 * so a failed read is logged as a category and answered with null.
 */
async function missingLimitSentence(
  service: SupabaseClient,
  mode: 'test' | 'live',
): Promise<string | null> {
  try {
    const missing = await plansWithoutLimit(limitReportStore(service, mode))
    if (missing.length === 0) return null
    const sentence = describePlansWithoutLimit(missing)
    // Also in the function log: the database column is read by no screen.
    console.warn(`billing: ${sentence}`)
    return sentence
  } catch {
    console.error('billing: missing-limit report could not be read')
    return null
  }
}

/**
 * The organization's Stripe customer, created at most once.
 *
 * Three independent guards, because two owner tabs pressing Subscribe at the
 * same instant is the ordinary case: the database claim is serialised by an
 * advisory lock and a primary key, and the Stripe request carries an idempotency
 * key derived from the organization so even a retried HTTP call returns the same
 * customer rather than making another.
 */
async function ensureCustomer(
  service: SupabaseClient,
  stripe: StripeClient,
  organizationId: string,
): Promise<string> {
  const { data: existing, error: existingError } = await service
    .from('billing_customers')
    .select('stripe_customer_id, deleted_at')
    .eq('organization_id', organizationId)
    .maybeSingle()

  /*
   * Fails closed. A read error left `existing` null, which reads here as "this
   * agency has no customer yet" — so the next few lines would create a SECOND
   * Stripe customer for an agency that already has one. The idempotency key
   * makes that harmless for a retry of the same request and not for this.
   */
  if (existingError) throw new Error('billing_customers unreadable')

  if (existing?.stripe_customer_id && existing.deleted_at === null) {
    return existing.stripe_customer_id as string
  }

  /*
   * A mapping exists but Stripe has deleted that customer.
   *
   * Creating another and handing it to Checkout would leave the agency mapped to
   * the dead one — app.billing_claim_customer keeps the first mapping, by design
   * — so every later webhook would resolve to a customer nobody can charge. Until
   * somebody deliberately re-links the agency, this is reported rather than
   * papered over.
   */
  if (existing?.stripe_customer_id && existing.deleted_at !== null) {
    throw new StripeApiError(
      'invalid_request',
      'This agency’s billing account was closed at our payment provider. Contact support.',
      409,
    )
  }

  const { data: organization } = await service
    .from('organizations')
    .select('name, email')
    .eq('id', organizationId)
    .maybeSingle()

  const created = await stripe.request<{ id: string }>(
    'POST',
    '/customers',
    {
      name: organization?.name ?? undefined,
      email: organization?.email ?? undefined,
      metadata: { organization_id: organizationId },
    },
    { idempotencyKey: customerIdempotencyKey(organizationId) },
  )

  const { data: claimed, error: claimError } = await service.rpc('billing_claim_customer', {
    p_organization_id: organizationId,
    p_stripe_customer_id: created.id,
    p_mode: stripe.mode,
    p_billing_email: organization?.email ?? null,
  })

  /*
   * The customer now EXISTS at Stripe. A discarded error here returned
   * `created.id` to Checkout with no row mapping it to this agency, so every
   * later webhook for it resolved to no organization and the agency's billing
   * was invisible to the product that created it. Raised instead: the
   * idempotency key means a retry adopts the same Stripe customer rather than
   * making another, so failing is recoverable and succeeding quietly is not.
   */
  if (claimError) throw new Error('billing_claim_customer failed')

  // The claim returns whichever customer is now mapped. If another request won
  // the race, that one is authoritative and this one's is abandoned — which is
  // why the idempotency key matters: Stripe returns the same object, so there is
  // nothing orphaned to abandon.
  const row = Array.isArray(claimed) ? claimed[0] : claimed
  return (row?.stripe_customer_id as string | undefined) ?? created.id
}

// -----------------------------------------------------------------------------

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (request.method !== 'POST') return failure('method_not_allowed', 'Use POST.', 405)

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return failure('malformed_request', 'That request could not be read.')
  }

  const action = typeof body.action === 'string' ? body.action : ''
  const organizationId = typeof body.organizationId === 'string' ? body.organizationId : ''
  if (organizationId === '') return failure('malformed_request', 'No agency was named.')

  const authorization = request.headers.get('Authorization') ?? ''
  if (authorization === '') return failure('auth_error', 'Sign in to manage billing.', 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (supabaseUrl === '' || anonKey === '' || serviceKey === '') {
    return failure('not_configured', 'Billing is unavailable right now.', 500)
  }

  const asUser = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: auth, error: authError } = await asUser.auth.getUser()
  if (authError || !auth?.user) return failure('auth_error', 'Sign in to manage billing.', 401)

  /*
   * The role check, against the caller's own membership, before anything
   * privileged exists. An organization id in a request body is a claim; this is
   * what turns it into a fact.
   */
  const role = await roleIn(asUser, organizationId, auth.user.id)
  if (role === null) {
    // The same answer a nonexistent agency gets. Confirming that another
    // tenant's agency exists is itself a leak.
    return failure('not_found', 'That agency could not be found.', 404)
  }
  if (role !== 'owner') {
    return failure('permission_denied', 'Only an owner can manage billing.', 403)
  }

  const service = serviceClient(supabaseUrl, serviceKey)
  const configured = resolveBillingConfig(Deno.env.toObject())

  if (!configured.ok) {
    /*
     * The expected state of this deployment. Recorded so the Billing page can
     * say so truthfully, answered with a named outcome, and never dressed up as
     * a temporary failure.
     */
    await reportPlatformState(service, false, null, describeConfigProblem(configured.problem))
    return json({
      ok: true,
      state: 'billing_not_configured',
      message: describeConfigProblem(configured.problem),
    })
  }

  const config = configured.config
  const stripe = new StripeClient({ secretKey: config.secretKey, mode: config.mode })

  try {
    switch (action) {
      /*
       * What the Billing page asks on load: is billing configured, and what is
       * sellable? Stripe is read here and nowhere else in the ordinary flow, so
       * routine navigation never touches it.
       */
      case 'status': {
        const plans = await refreshCatalogue(service, stripe, config)
        /*
         * A sold plan with no authored limit is unlimited, silently. It is also
         * a plan key the public pricing page cannot name, so it would be dropped
         * from that page. Said here, where the operator already looks.
         */
        const missingLimit = plans > 0 ? await missingLimitSentence(service, config.mode) : null
        await reportPlatformState(
          service,
          true,
          config.mode,
          missingLimit ??
            (plans > 0
              ? 'Stripe is configured.'
              : 'Stripe is configured, but no sellable plan was found.'),
        )
        return json({ ok: true, state: 'configured', mode: config.mode, plans })
      }

      case 'checkout': {
        const planKey = typeof body.planKey === 'string' ? body.planKey : ''
        if (planKey === '') return failure('malformed_request', 'No plan was chosen.')

        /*
         * CLOSURE IS ASKED FIRST, BEFORE ANY STRIPE WORK. An agency that has
         * asked to close must not be able to buy a subscription: the purge
         * refuses while one is live, so the purchase would wedge the agency's
         * own deletion open for ever. The interface withdraws the control too,
         * but anybody can POST here, so this is the half that holds.
         *
         * Fails closed. `closure_state_of` answers 'open' for an organization
         * that does not exist, so a null here is a failure to READ, not an
         * absent agency, and it is refused.
         */
        const { data: closure, error: closureError } = await service.rpc('closure_state_of', {
          p_organization_id: organizationId,
        })
        const closureRefusal = closureCheckoutRefusal(
          closureError || typeof closure !== 'string' ? null : (closure as ClosureState),
        )
        if (closureRefusal) {
          return failure(closureRefusal.category, closureRefusal.message, closureRefusal.status)
        }

        /*
         * The plan key becomes a price HERE, from the catalogue, and a price
         * arriving in the request body is not read at all. That is the whole
         * defence against price tampering.
         */
        const { data: resolved, error: resolveError } = await service.rpc('billing_resolve_plan', {
          p_plan_key: planKey,
          p_mode: config.mode,
        })
        // A catalogue that could not be READ is not a plan that is not sold. The
        // discarded error answered 404 "that plan is not available", which sent
        // an owner looking for a plan that was there all along.
        if (resolveError) throw new Error('plan unreadable')
        const plan = Array.isArray(resolved) ? resolved[0] : resolved
        if (!plan?.stripe_price_id) {
          return failure('plan_unavailable', 'That plan is not available.', 404)
        }

        /*
         * This agency's subscription history, read once and asked two
         * questions. Not two queries, and deliberately not `.maybeSingle()`:
         * that reports "more than one row" as an error, and an error whose
         * value is discarded reads as "no live subscription" — which is the one
         * answer that must never be wrong here.
         */
        const { data: history, error: historyError } = await service
          .from('billing_subscriptions')
          .select('status')
          .eq('organization_id', organizationId)

        // Fails closed. Not knowing whether an agency is subscribed is not a
        // reason to sell them a second subscription.
        if (historyError) {
          return failure('checkout_unavailable', 'Checkout could not be opened.', 503)
        }

        const rows = (history ?? []) as { status: SubscriptionStatus }[]
        const statuses = rows.map((row) => row.status)

        // An agency that already has a live subscription does not get a second.
        if (statuses.some(isLiveStatus)) {
          return failure('already_subscribed', 'This agency already has a subscription.', 409)
        }

        /*
         * One trial per agency, ever. See TRIAL_SPENT_BY for which statuses
         * spend it and why.
         *
         * The subscription belongs to the ORGANIZATION, so one person running
         * four agencies gets four trials. That follows from the tenancy model
         * and is a commercial decision to revisit deliberately, not a bug to
         * patch here with a rule keyed on whoever happened to click.
         */
        const trialAlreadyUsed = statuses.some((status) => TRIAL_SPENT_BY.includes(status))
        const trialPeriodDays = trialAlreadyUsed ? 0 : config.trialDays

        // A Checkout session this agency already has open is reused rather than
        // replaced: every extra session is another chance for two to complete.
        const { data: openSession, error: openError } = await service.rpc('billing_open_checkout', {
          p_organization_id: organizationId,
          p_plan_key: planKey,
        })
        // Fails closed: not knowing whether one is already open is not a reason
        // to open a second. The error was discarded, which read as "none open".
        if (openError) throw new Error('open checkout unreadable')
        if (typeof openSession === 'string' && openSession !== '') {
          const existing = await stripe.request<{ url?: string; status?: string }>(
            'GET',
            `/checkout/sessions/${openSession}`,
          )
          if (existing.status === 'open' && typeof existing.url === 'string') {
            return json({ ok: true, url: existing.url, reused: true })
          }
        }

        const customerId = await ensureCustomer(service, stripe, organizationId)
        const params = checkoutSessionParams(
          {
            organizationId,
            customerId,
            priceId: plan.stripe_price_id,
            planKey,
            trialPeriodDays,
          },
          config.appUrl,
        )
        if (params === null) {
          return failure('not_configured', 'Billing is not configured correctly.', 500)
        }

        const attempt = typeof body.attempt === 'string' ? body.attempt.slice(0, 64) : 'default'
        const session = await stripe.request<{ id: string; url?: string; expires_at?: number }>(
          'POST',
          '/checkout/sessions',
          params as Record<string, never>,
          { idempotencyKey: checkoutIdempotencyKey(organizationId, planKey, attempt) },
        )

        const { error: recordError } = await service.rpc('billing_record_checkout', {
          p_organization_id: organizationId,
          p_stripe_session_id: session.id,
          p_plan_key: planKey,
          p_stripe_price_id: plan.stripe_price_id,
          p_mode: config.mode,
          p_expires_at: new Date((session.expires_at ?? 0) * 1000).toISOString(),
          p_created_by: auth.user.id,
        })
        /*
         * This row is what `billing_open_checkout` finds, so a session that was
         * never recorded can never be REUSED: the owner's next attempt opens a
         * second one against the same agency. It was a bare `await` and could
         * not fail visibly. The Stripe idempotency key makes the retry safe.
         */
        if (recordError) throw new Error('billing_record_checkout failed')

        if (typeof session.url !== 'string') {
          return failure('checkout_unavailable', 'Checkout could not be opened.', 502)
        }
        return json({ ok: true, url: session.url, reused: false })
      }

      /*
       * Moving an existing subscription to another plan, in the app, so that the
       * rule "never move to a tier below the vehicles you have" can be enforced.
       *
       * Sits inside the switch and therefore AFTER the owner-only check above:
       * an admin may not change the plan, and this case adds no role check of
       * its own. It is deliberately not behind a billing write gate - an agency
       * in a restricted state must still be able to fix its own billing.
       *
       * As with checkout, only the plan KEY is read from the body.
       */
      case 'change_plan': {
        const planKey = typeof body.planKey === 'string' ? body.planKey : ''
        if (planKey === '') return failure('malformed_request', 'No plan was chosen.')
        const attempt = typeof body.attempt === 'string' ? body.attempt.slice(0, 64) : undefined

        const store: PlanChangeStore = {
          async reportMissingLimit(key) {
            // The triggering key is always reported, even if the catalogue read fails.
            const sentence =
              (await missingLimitSentence(service, config.mode)) ?? describePlansWithoutLimit([key])
            await reportPlatformState(service, true, config.mode, sentence)
          },
          async noteChange({ organizationId: id, tier, subscriptionId, actorUserId }) {
            const { error } = await service.rpc('billing_note_event', {
              p_organization_id: id,
              // Not 'plan_changed': the webhook records that kind, with a
              // notification, when Stripe confirms. This is the request.
              p_kind: 'subscription_updated',
              // An owner reads this row on the Billing page, so it names the
              // tier; `pro_monthly` is a catalogue key, not a name.
              p_summary: planChangeNote(tier),
              p_actor_user_id: actorUserId,
              p_stripe_object_id: subscriptionId,
            })
            if (error) throw new Error('note_failed')
          },
          async resolvePlan(key) {
            const { data: resolved, error: resolveError } = await service.rpc(
              'billing_resolve_plan',
              { p_plan_key: key, p_mode: config.mode },
            )
            if (resolveError) throw new Error('plan unreadable')
            const plan = Array.isArray(resolved) ? resolved[0] : resolved
            if (!plan?.stripe_price_id) return null

            const { data: limits, error: limitError } = await service
              .from('plan_vehicle_limits')
              .select('vehicle_limit, tier')
              .eq('plan_key', key)
            // Fails closed: not knowing the limit is not a reason to allow the move.
            if (limitError) throw new Error('plan limit unreadable')
            const limit = (limits ?? [])[0] as { vehicle_limit: number; tier: string } | undefined
            return {
              stripePriceId: plan.stripe_price_id as string,
              vehicleLimit: limit?.vehicle_limit ?? null,
              tier: limit?.tier ?? null,
            }
          },
          async effectiveSubscription(id) {
            const { data, error } = await service.rpc('billing_effective_subscription', {
              p_organization_id: id,
            })
            if (error) throw new Error('subscription unreadable')
            const row = Array.isArray(data) ? data[0] : data
            if (!row?.stripe_subscription_id) return null
            return {
              stripeSubscriptionId: row.stripe_subscription_id as string,
              status: row.status as SubscriptionStatus,
            }
          },
          async vehicleLimitOverride(id) {
            const { data, error } = await service
              .from('organizations')
              .select('vehicle_limit_override')
              .eq('id', id)
              .maybeSingle()
            if (error) throw new Error('override unreadable')
            return (data?.vehicle_limit_override as number | null | undefined) ?? null
          },
          async vehicleCount(id) {
            const { data, error } = await service.rpc('vehicle_count_of', {
              p_organization_id: id,
            })
            if (error || typeof data !== 'number') throw new Error('vehicle count unreadable')
            return data
          },
        }

        const result = await changePlan(store, stripe, {
          organizationId,
          planKey,
          attempt,
          actorUserId: auth.user.id,
        })
        if (!result.ok)
          return failure(result.category, result.message, result.status, result.detail)
        return json({ ok: true })
      }

      case 'portal': {
        /*
         * The customer is resolved from OUR mapping, never from the request. A
         * caller-supplied Stripe customer id would be a portal session for
         * somebody else's billing.
         */
        const { data: mapping, error: mappingError } = await service
          .from('billing_customers')
          .select('stripe_customer_id, deleted_at')
          .eq('organization_id', organizationId)
          .maybeSingle()

        // A read that failed is not an agency without billing. The discarded
        // error answered 404 to a paying customer trying to fix their card.
        if (mappingError) throw new Error('billing_customers unreadable')

        if (!mapping?.stripe_customer_id || mapping.deleted_at !== null) {
          return failure('no_billing_account', 'This agency has no billing account yet.', 404)
        }

        /*
         * Opened on a configuration with plan switching off, so a tier change
         * cannot bypass the fleet check in change_plan. If that configuration
         * cannot be ensured the portal still opens, on the account default, and
         * the operator is told: a customer must always be able to fix a card.
         */
        const session = await openPortalSession(
          stripe,
          mapping.stripe_customer_id as string,
          config.appUrl,
          (reason) => reportPlatformState(service, true, config.mode, reason),
        )
        if (session === null) {
          return failure('portal_unavailable', 'The billing portal could not be opened.', 502)
        }
        return json({ ok: true, url: session.url })
      }

      /*
       * Reconciliation. For a delayed webhook, a delivery that never arrived, or
       * a support investigation — it reads Stripe and applies what it finds.
       * Never called on a route render: the projection serves ordinary access
       * decisions, and Stripe is asked only when somebody asks.
       */
      case 'reconcile': {
        const { data: mapping, error: mappingError } = await service
          .from('billing_customers')
          .select('stripe_customer_id')
          .eq('organization_id', organizationId)
          .maybeSingle()

        /*
         * Fails closed, for the same reason the whole of this case was rewritten
         * below: a discarded error here answered
         *
         *     HTTP 200  { ok: true, state: 'no_billing_account', applied: 0 }
         *
         * to an agency that has a billing account and could not be read. That is
         * the same false success, one step earlier.
         */
        if (mappingError) throw new Error('billing_customers unreadable')

        if (!mapping?.stripe_customer_id) {
          return json({ ok: true, state: 'no_billing_account', applied: 0 })
        }

        /*
         * Stamped BEFORE the read, not after.
         *
         * The projection refuses anything older than what produced its current
         * contents. A clock taken after the read would be newer than any webhook
         * generated DURING the read — so those events would arrive, be judged
         * stale, and be dropped for good. Taken before, the read is exactly as
         * fresh as the moment it describes, and a genuinely newer webhook still
         * wins.
         */
        const readAt = new Date().toISOString()

        const list = await stripe.request<{ data?: StripeSubscription[] }>(
          'GET',
          '/subscriptions',
          {
            customer: mapping.stripe_customer_id,
            status: 'all',
            limit: 10,
            expand: ['data.items.data.price'],
          },
        )

        /*
         * The loop and the note moved to ../_shared/billing-reconcile.ts, where
         * a test can reach them. They used to be here, and the apply call's
         * `error` was never destructured: a projection write that was refused,
         * or that never resolved at all because it was addressed to the
         * unexposed `app` schema, left the counter at zero and answered
         *
         *     HTTP 200  { ok: true, state: 'reconciled', applied: 0 }
         *
         * which is indistinguishable from "Stripe and the projection already
         * agree". Every failure is now raised and lands in the handler below as
         * `billing_unavailable`, HTTP 500.
         */
        const applied = await reconcileSubscriptions(
          async (fn, params) => await service.rpc(fn, params),
          {
            organizationId,
            actorUserId: auth.user.id,
            subscriptions: list.data ?? [],
            readAt,
          },
        )

        return json({ ok: true, state: 'reconciled', applied })
      }

      default:
        return failure('malformed_request', 'That billing action is not supported.')
    }
  } catch (error) {
    /*
     * A category and a sentence written here. Never Stripe's message: a provider
     * error body commonly echoes the request, and the request carried the
     * credential.
     */
    if (error instanceof StripeApiError) {
      console.error(`billing: ${action} failed (${error.category})`)
      const status = error.category === 'rate_limited' ? 429 : 502
      return failure(error.category, error.message, status)
    }
    console.error(`billing: ${action} failed (unexpected)`)
    return failure('billing_unavailable', 'Billing is unavailable right now.', 500)
  }
})
