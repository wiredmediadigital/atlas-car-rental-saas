// @vitest-environment node
/**
 * The read-only wind-down, against a real PostgreSQL.
 *
 * An agency without a live subscription keeps everything it can READ and loses
 * everything it can WRITE. That sentence is a commercial decision, and this file
 * exists because a commercial decision implemented in 54 policies and four
 * function bodies is only as true as the last person to edit one of them.
 *
 * Three things are being asserted, and the second is the one that matters most.
 *
 *   1. THE MAPPING. Which Stripe statuses restrict and which do not. past_due
 *      must not restrict — Stripe is still retrying, and a large share of those
 *      retries succeed. unpaid and canceled must, because that is Stripe saying
 *      it has given up.
 *
 *   2. THAT READS SURVIVE. Every test that asserts a write is refused is paired
 *      with one asserting the same actor can still read the same table. A
 *      regression here would not look like a bug: it would look like the
 *      product working, right up until a customer with four years of records
 *      stopped paying and found they could not open any of them.
 *
 *   3. THAT THE WAYS OUT STAY OPEN. Billing, settings, the owner's own profile,
 *      removing staff and transferring ownership all keep working while
 *      restricted. A restriction nobody can undo from inside is not a
 *      restriction, it is a trap.
 *
 * Nothing here talks to Stripe. The webhook's own half is billing.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase

interface Cast {
  organizationId: string
  owner: string
  admin: string
  manager: string
  staff: string
  outsider: string
}

let cast: Cast
let seq = 0

async function seedCast(): Promise<Cast> {
  seq += 1
  const owner = await signUp(db, {
    email: `owner${seq}@restrict.test`,
    fullName: 'Owner One',
    organizationName: `Restricted ${seq}`,
    currency: 'EUR',
    timeZone: 'Europe/Paris',
  })
  if (!owner.organizationId) throw new Error('provisioning failed')

  const admin = await signUp(db, { email: `admin${seq}@restrict.test`, fullName: 'Admin One' })
  const manager = await signUp(db, { email: `manager${seq}@restrict.test`, fullName: 'Mgr One' })
  const staff = await signUp(db, { email: `staff${seq}@restrict.test`, fullName: 'Staff One' })
  const outsider = await signUp(db, { email: `out${seq}@restrict.test`, fullName: 'Outsider' })

  await addMember(db, owner.organizationId, admin.userId, 'admin')
  await addMember(db, owner.organizationId, manager.userId, 'manager')
  await addMember(db, owner.organizationId, staff.userId, 'staff')

  return {
    organizationId: owner.organizationId,
    owner: owner.userId,
    admin: admin.userId,
    manager: manager.userId,
    staff: staff.userId,
    outsider: outsider.userId,
  }
}

/**
 * Records a customer the way the product does: the customer-phone-identity Edge
 * Function validates the number against the chosen country and then calls this
 * service-role RPC with the signed-in actor. The RPC rechecks the actor's
 * active membership, role and the billing write gate before it writes, so a
 * restricted agency is refused here exactly as it would be at PostgREST.
 */
function recordCustomer(actorId: string, organizationId: string, details: Record<string, unknown>) {
  return db.asServiceRole(actorId, (session) =>
    session.sql<{ id: string }>(
      `select (public.customer_create_with_phone_identity(
         $1, true, $2, $3::jsonb, '[]'::jsonb
       )).id`,
      [
        actorId,
        organizationId,
        JSON.stringify({
          customer_type: 'individual',
          phone: '06 12 34 56 78',
          phone_country_code: 'FR',
          phone_e164: '+33612345678',
          ...details,
        }),
      ],
    ),
  )
}

/** Puts the deployment into a configured state, the way the billing service would. */
async function configurePlatform(organizationId: string): Promise<void> {
  await db.sql(`select app.billing_report_platform_state(true, 'test', 'Stripe is configured.')`)
  await db.sql(`select app.billing_replace_catalogue($1::jsonb)`, [
    JSON.stringify([
      {
        plan_key: 'standard',
        display_name: 'Standard',
        stripe_price_id: 'price_test_standard',
        currency: 'EUR',
        amount_minor: 4900,
        interval: 'month',
        interval_count: 1,
        mode: 'test',
        sort_order: 0,
      },
    ]),
  ])
  await db.sql(`select app.billing_claim_customer($1, $2, 'test', $3)`, [
    organizationId,
    `cus_test_${organizationId.slice(0, 8)}`,
    'billing@agency.test',
  ])
}

/** Applies a subscription the way a verified webhook would. */
async function applySubscription(organizationId: string, status: string): Promise<void> {
  await db.sql(
    `select app.billing_apply_subscription(
       $1, $2, 'test', $3::public.stripe_subscription_status, 'price_test_standard',
       'EUR', 4900, 'month', 1, 1,
       now() - interval '5 days', now() + interval '25 days',
       false, null, null, null, null, null,
       now(), $4
     )`,
    [
      `sub_test_${organizationId.slice(0, 8)}`,
      `cus_test_${organizationId.slice(0, 8)}`,
      status,
      `evt_${status}_${organizationId.slice(0, 8)}`,
    ],
  )
}

async function clearSubscriptions(): Promise<void> {
  await db.exec(`
    select app.billing_writing();
    delete from public.billing_subscriptions;
  `)
}

/** The state as the product sees it, read through the member-facing function. */
async function accessState(actor: string): Promise<string> {
  const [row] = await db.asUser(actor, (session) =>
    session.sql<{ state: string }>(`select public.billing_access($1) as state`, [
      cast.organizationId,
    ]),
  )
  return row!.state
}

/** Puts the agency into the fully restricted state used by most tests below. */
async function restrict(): Promise<void> {
  await clearSubscriptions()
  await applySubscription(cast.organizationId, 'canceled')
}

beforeAll(async () => {
  db = await TestDatabase.create()
})

afterAll(async () => {
  await db.close()
})

beforeEach(async () => {
  cast = await seedCast()
  await configurePlatform(cast.organizationId)
})

// ---------------------------------------------------------------------------
// 1. The mapping
// ---------------------------------------------------------------------------

describe('Stripe status becomes product access', () => {
  const KEEPS_ACCESS = ['active', 'trialing', 'past_due', 'incomplete'] as const
  const RESTRICTS = ['unpaid', 'canceled', 'paused', 'incomplete_expired'] as const

  it.each(KEEPS_ACCESS)('%s is not restricted', async (status) => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, status)
    expect(await accessState(cast.owner)).not.toBe('restricted')
  })

  it.each(RESTRICTS)('%s is restricted', async (status) => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, status)
    expect(await accessState(cast.owner)).toBe('restricted')
  })

  it('calls a healthy subscription normal and a retrying one attention', async () => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'active')
    expect(await accessState(cast.owner)).toBe('normal')

    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'trialing')
    expect(await accessState(cast.owner)).toBe('normal')

    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'past_due')
    expect(await accessState(cast.owner)).toBe('attention')
  })

  it('restricts an agency that has never subscribed', async () => {
    await clearSubscriptions()
    expect(await accessState(cast.owner)).toBe('restricted')
  })

  it('leaves a deployment that never launched billing alone', async () => {
    /*
     * The self-hosted case, and the one that must never be locked out: no
     * Stripe credential and no sellable plan means nobody was ever offered a
     * subscription, so there is nothing to withhold.
     */
    await clearSubscriptions()
    await db.sql(`select app.billing_report_platform_state(false, null, 'Not configured.')`)
    await db.sql(`select app.billing_replace_catalogue('[]'::jsonb)`)

    expect(await accessState(cast.owner)).toBe('platform_unconfigured')

    await db.asUser(cast.manager, (session) =>
      session.sql(
        `insert into public.vehicles (organization_id, make, model, registration_plate, currency, daily_rate_minor)
         values ($1, 'Toyota', 'Corolla', $2, 'EUR', 45000)`,
        [cast.organizationId, `UNCONF-${seq}`],
      ),
    )
  })
})

// ---------------------------------------------------------------------------
// 2. Read-only, and genuinely read-only
// ---------------------------------------------------------------------------

describe('a restricted agency', () => {
  beforeEach(async () => {
    // Something to read later, written while the subscription was still live.
    await applySubscription(cast.organizationId, 'active')
    await db.asUser(cast.manager, (session) =>
      session.sql(
        `insert into public.vehicles (organization_id, make, model, registration_plate, currency, daily_rate_minor)
         values ($1, 'Toyota', 'Corolla', $2, 'EUR', 45000)`,
        [cast.organizationId, `PLATE-${seq}`],
      ),
    )
    await recordCustomer(cast.staff, cast.organizationId, {
      first_name: 'Past',
      last_name: 'Customer',
      email: `past-${seq}@example.test`,
    })
    await restrict()
  })

  it('can still read everything it recorded', async () => {
    const vehicles = await db.asUser(cast.staff, (session) =>
      session.sql(`select id from public.vehicles where organization_id = $1`, [
        cast.organizationId,
      ]),
    )
    const customers = await db.asUser(cast.staff, (session) =>
      session.sql(`select id from public.customers where organization_id = $1`, [
        cast.organizationId,
      ]),
    )

    expect(vehicles).toHaveLength(1)
    expect(customers).toHaveLength(1)
  })

  it('can still run the reports it could run before', async () => {
    const rows = await db.asUser(cast.owner, (session) =>
      session.sql(
        `select * from public.organization_overview($1::uuid, now() - interval '30 days', now())`,
        [cast.organizationId],
      ),
    )
    expect(rows).toHaveLength(1)
  })

  it('cannot create a vehicle', async () => {
    await db.asUser(cast.manager, (session) =>
      session.expectRejection(
        () =>
          session.sql(
            `insert into public.vehicles (organization_id, make, model, registration_plate, currency, daily_rate_minor)
             values ($1, 'New', 'Car', $2, 'EUR', 45000)`,
            [cast.organizationId, `BLOCKED-${seq}`],
          ),
        /row-level security/i,
      ),
    )
  })

  it('cannot create a customer', async () => {
    await expect(
      recordCustomer(cast.staff, cast.organizationId, {
        first_name: 'New',
        last_name: 'Customer',
        email: `new-${seq}@example.test`,
      }),
    ).rejects.toThrow(/no active subscription/i)
  })

  it('cannot change a vehicle it already has', async () => {
    const affected = await db.asUser(cast.manager, (session) =>
      session.sql(
        `update public.vehicles set model = 'Renamed' where organization_id = $1
                   returning id`,
        [cast.organizationId],
      ),
    )
    expect(affected).toHaveLength(0)
  })

  it('cannot delete a customer it already has', async () => {
    const affected = await db.asUser(cast.admin, (session) =>
      session.sql(`delete from public.customers where organization_id = $1 returning id`, [
        cast.organizationId,
      ]),
    )
    expect(affected).toHaveLength(0)
  })

  it('is refused at every role, including the owner', async () => {
    for (const actor of [cast.owner, cast.admin, cast.manager, cast.staff]) {
      await db.asUser(actor, (session) =>
        session.expectRejection(
          () =>
            session.sql(
              `insert into public.customers (organization_id, first_name, last_name)
               values ($1, 'Role', 'Test')`,
              [cast.organizationId],
            ),
          /permission denied for table customers|row-level security/i,
        ),
      )
    }
  })
})

// ---------------------------------------------------------------------------
// 3. The ways out stay open
// ---------------------------------------------------------------------------

describe('while restricted, an agency can still', () => {
  beforeEach(restrict)

  it('reach its own Billing workspace', async () => {
    const [row] = await db.asUser(cast.owner, (session) =>
      session.sql<{ access_state: string }>(`select * from public.billing_overview($1)`, [
        cast.organizationId,
      ]),
    )
    expect(row!.access_state).toBe('restricted')
  })

  it('see the plans it could buy', async () => {
    const plans = await db.asUser(cast.owner, (session) =>
      session.sql(`select * from public.billing_available_plans($1)`, [cast.organizationId]),
    )
    expect(plans.length).toBeGreaterThan(0)
  })

  it('correct the address its invoices are sent to', async () => {
    await db.asUser(cast.owner, (session) =>
      session.sql(`select public.billing_set_email($1, 'new-billing@agency.test')`, [
        cast.organizationId,
      ]),
    )
    const [row] = await db.sql<{ billing_email: string }>(
      `select billing_email from public.billing_customers where organization_id = $1`,
      [cast.organizationId],
    )
    expect(row!.billing_email).toBe('new-billing@agency.test')
  })

  it('edit its own agency settings', async () => {
    const affected = await db.asUser(cast.admin, (session) =>
      session.sql(
        `update public.organizations set name = 'Renamed Agency' where id = $1
                   returning id`,
        [cast.organizationId],
      ),
    )
    expect(affected).toHaveLength(1)
  })

  it('edit a person their own profile', async () => {
    const affected = await db.asUser(cast.staff, (session) =>
      session.sql(
        `update public.profiles set full_name = 'Renamed Person' where id = $1
                   returning id`,
        [cast.staff],
      ),
    )
    expect(affected).toHaveLength(1)
  })

  it('remove a member of staff', async () => {
    await db.asUser(cast.owner, (session) =>
      session.sql(`select public.remove_team_member($1, $2)`, [cast.organizationId, cast.staff]),
    )
    const rows = await db.sql(
      `select 1 from public.organization_members where organization_id = $1 and user_id = $2`,
      [cast.organizationId, cast.staff],
    )
    expect(rows).toEqual([])
  })

  it('hand the agency to somebody who can pay for it', async () => {
    /*
     * The single most important exemption in the whole design. An agency whose
     * owner has gone needs this to reach a paying subscription at all; gating
     * it would make the restriction permanent by construction.
     */
    await db.asUser(cast.owner, (session) =>
      session.sql(`select public.transfer_organization_ownership($1, $2)`, [
        cast.organizationId,
        cast.admin,
      ]),
    )
    const [row] = await db.sql<{ role: string }>(
      `select role from public.organization_members where organization_id = $1 and user_id = $2`,
      [cast.organizationId, cast.admin],
    )
    expect(row!.role).toBe('owner')
  })

  it('put away the notification telling it that it is restricted', async () => {
    const feed = await db.asUser(cast.owner, (session) =>
      session.sql<{ fingerprint: string; severity: string }>(
        `select fingerprint, severity from public.notification_feed($1)`,
        [cast.organizationId],
      ),
    )
    const billing = feed.find((row) => row.fingerprint.startsWith('billing_attention:'))
    expect(billing?.severity).toBe('urgent')

    await db.asUser(cast.owner, (session) =>
      session.sql(`select public.notification_dismiss($1, $2)`, [
        cast.organizationId,
        billing!.fingerprint,
      ]),
    )
  })
})

// ---------------------------------------------------------------------------
// 4. The functions that bypass RLS
// ---------------------------------------------------------------------------

describe('functions that write around the policies', () => {
  let vehicleId: string
  let lenderId: string
  let agreementId: string

  beforeEach(async () => {
    await applySubscription(cast.organizationId, 'active')

    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Dacia', 'Logan', $2, 'EUR', 30000) returning id`,
      [cast.organizationId, `FIN-${seq}`],
    )
    const [lender] = await db.sql<{ id: string }>(
      `insert into public.lenders (organization_id, name, kind) values ($1, 'A Bank', 'bank')
       returning id`,
      [cast.organizationId],
    )
    const [agreement] = await db.sql<{ id: string }>(
      `insert into public.financing_agreements (
         organization_id, vehicle_id, lender_id, mode, currency,
         financed_amount_minor, rate_bps, installments_count,
         payment_frequency, first_payment_on, schedule_anchor_day, starts_on
       ) values ($1, $2, $3, 'amortizing', 'EUR', 1200000, 600, 24,
         'monthly', current_date, extract(day from current_date)::smallint, current_date)
       returning id`,
      [cast.organizationId, vehicle!.id, lender!.id],
    )
    vehicleId = vehicle!.id
    lenderId = lender!.id
    agreementId = agreement!.id

    await restrict()
  })

  it('refuses to activate a financing agreement', async () => {
    await db.asUser(cast.admin, (session) =>
      session.expectRejection(
        () => session.sql(`select public.financing_activate_agreement($1)`, [agreementId]),
        /no active subscription/i,
      ),
    )
  })

  it('refuses to generate a financing schedule', async () => {
    await db.asUser(cast.admin, (session) =>
      session.expectRejection(
        () => session.sql(`select public.financing_generate_schedule($1)`, [agreementId]),
        /no active subscription/i,
      ),
    )
  })

  it('still answers "not found" for another agency, not "unpaid"', async () => {
    /*
     * The order of the checks inside the function. Billing is asked only after
     * the record is found and the role is confirmed, so an id belonging to
     * somebody else cannot be used to learn which agencies have stopped paying.
     */
    await db.asUser(cast.outsider, (session) =>
      session.expectRejection(
        () => session.sql(`select public.financing_activate_agreement($1)`, [agreementId]),
        /not found/i,
      ),
    )
  })

  it('refuses to invite new staff', async () => {
    await db.asUser(cast.owner, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select * from public.create_team_invitation($1, $2, 'staff')`, [
            cast.organizationId,
            `recruit-${seq}@example.test`,
          ]),
        /no active subscription/i,
      ),
    )
  })

  it('refuses to resend an invitation issued while it was paying', async () => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'active')
    const [invitation] = await db.asUser(cast.owner, (session) =>
      session.sql<{ invitation_id: string }>(
        `select * from public.create_team_invitation($1, $2, 'staff')`,
        [cast.organizationId, `recruit2-${seq}@example.test`],
      ),
    )
    await restrict()

    await db.asUser(cast.owner, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select * from public.resend_team_invitation($1)`, [
            invitation!.invitation_id,
          ]),
        /no active subscription/i,
      ),
    )
  })

  it('still lets an invitation be revoked', async () => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'active')
    const [invitation] = await db.asUser(cast.owner, (session) =>
      session.sql<{ invitation_id: string }>(
        `select * from public.create_team_invitation($1, $2, 'staff')`,
        [cast.organizationId, `recruit3-${seq}@example.test`],
      ),
    )
    await restrict()

    await db.asUser(cast.owner, (session) =>
      session.sql(`select public.revoke_team_invitation($1)`, [invitation!.invitation_id]),
    )
    const [row] = await db.sql<{ revoked_at: string | null }>(
      `select revoked_at from public.organization_invitations where id = $1`,
      [invitation!.invitation_id],
    )
    expect(row!.revoked_at).not.toBeNull()
  })

  it('lets all of it through again once the subscription is live', async () => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'active')

    const [written] = await db.asUser(cast.admin, (session) =>
      session.sql<{ n: number }>(`select public.financing_generate_schedule($1) as n`, [
        agreementId,
      ]),
    )
    expect(written!.n).toBe(24)
    expect(vehicleId).toBeTruthy()
    expect(lenderId).toBeTruthy()
  })
})

// ---------------------------------------------------------------------------
// 5. past_due keeps working, because Stripe has not given up
// ---------------------------------------------------------------------------

describe('an agency whose card just failed', () => {
  beforeEach(async () => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'past_due')
  })

  it('is told to pay attention, not shut out', async () => {
    expect(await accessState(cast.owner)).toBe('attention')
  })

  it('carries on working', async () => {
    await recordCustomer(cast.staff, cast.organizationId, {
      first_name: 'Still',
      last_name: 'Working',
      email: `pastdue-${seq}@example.test`,
    })
    const rows = await db.asUser(cast.staff, (session) =>
      session.sql(`select id from public.customers where organization_id = $1`, [
        cast.organizationId,
      ]),
    )
    expect(rows).toHaveLength(1)
  })

  it('is shut out the moment Stripe moves it to unpaid', async () => {
    await clearSubscriptions()
    await applySubscription(cast.organizationId, 'unpaid')
    expect(await accessState(cast.owner)).toBe('restricted')

    await expect(
      recordCustomer(cast.staff, cast.organizationId, { first_name: 'No', last_name: 'Longer' }),
    ).rejects.toThrow(/no active subscription/i)
  })
})

// ---------------------------------------------------------------------------
// 6. The shape of the gate itself
//
// These do not exercise behaviour; they assert that the gate is where it is
// supposed to be and nowhere it is not. They are the tests that catch a later
// migration adding an ungated write policy, or folding the billing check into
// the role helper and taking reads down with it.
// ---------------------------------------------------------------------------

describe('the gate, structurally', () => {
  it('is on no SELECT policy anywhere', async () => {
    const rows = await db.sql<{ tablename: string; policyname: string }>(`
      select tablename, policyname from pg_policies
      where schemaname = 'public' and cmd = 'SELECT'
        and coalesce(qual, '') like '%billing_may_write%'
    `)
    expect(rows).toEqual([])
  })

  /**
   * PERMISSIVE policies only. A RESTRICTIVE policy is ANDed with the rest, so it
   * can narrow a write but can never grant one: an agency whose subscription has
   * lapsed is still stopped by the permissive policy that carries the gate, no
   * matter how many restrictive policies a table later grows. Requiring
   * `billing_may_write` inside a restrictive policy would assert nothing, and
   * writing it there would read as though the evidence rule only applied while
   * the agency was paying -- which is the opposite of the intent.
   *
   * The distinction first mattered when `contract_evidence_added_after_issue`
   * arrived on `rental_contracts`: the first restrictive write policy on any of
   * these tables, and so the first thing this scan caught that was not a hole.
   * The teeth are unchanged -- every policy that can GRANT a write still has to
   * carry the gate.
   */
  it('is on every permissive write policy of every tenant data table', async () => {
    const rows = await db.sql<{ tablename: string; policyname: string }>(`
      select tablename, policyname from pg_policies
      where schemaname = 'public'
        and cmd <> 'SELECT'
        and permissive = 'PERMISSIVE'
        and tablename in (
          'vehicles','vehicle_images','vehicle_documents','gps_unit_assignments',
          'customers','customer_documents',
          'rentals','rental_line_items','rental_drivers','rental_contracts',
          'rental_condition_photos','payments',
          'expenses','expense_categories','expense_vendors','expense_attachments',
          'lenders','financing_agreements','financing_payments','financing_documents')
        and coalesce(qual, '') || coalesce(with_check, '') not like '%billing_may_write%'
    `)
    expect(rows).toEqual([])
  })

  // 54 at the time the gate shipped, plus booking_leads_insert and
  // booking_leads_update (20261113100200). booking_leads_delete is deliberately
  // not among them: a restricted agency still owes a renter an erasure.
  //
  // Then rental_invoices_insert, _update and _delete (20261203100000). All
  // three carry the gate: a restricted agency may read the invoices it has
  // already issued, and may raise no new ones — billing is precisely the
  // subject an unpaid agency must not be able to act on.
  //
  // Then payment_allocations_insert (20261203100100). There is no update or
  // delete policy to gate: an allocation is immutable, and the only way to
  // undo one is a second, negative allocation — which is an insert, and so
  // is gated by the same policy.
  it('covers 60 write policies and no fewer', async () => {
    const [row] = await db.sql<{ n: number }>(`
      select count(*)::int as n from pg_policies
      where schemaname = 'public' and cmd <> 'SELECT'
        and coalesce(qual, '') || coalesce(with_check, '') like '%billing_may_write%'
    `)
    expect(row!.n).toBe(60)
  })

  it('is not inside app.has_min_role, which guards reads too', async () => {
    const [row] = await db.sql<{ body: string }>(`
      select pg_get_functiondef(p.oid) as body from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'app' and p.proname = 'has_min_role'
    `)
    expect(row!.body).not.toMatch(/billing/i)
  })

  it('is executable by authenticated and by nobody else', async () => {
    const [row] = await db.sql<{ auth: boolean; anon: boolean; pub: boolean }>(`
      select has_function_privilege('authenticated', 'app.billing_may_write(uuid)', 'EXECUTE') as auth,
             has_function_privilege('anon', 'app.billing_may_write(uuid)', 'EXECUTE') as anon,
             has_function_privilege('public', 'app.billing_may_write(uuid)', 'EXECUTE') as pub
    `)
    expect(row!.auth).toBe(true)
    expect(row!.anon).toBe(false)
    expect(row!.pub).toBe(false)
  })

  it.each(['rental_substitute_vehicle', 'rental_reschedule', 'rental_swap_vehicle'])(
    '%s keeps tenant authorization before the billing gate',
    async (proname) => {
      const [row] = await db.sql<{
        security_definer: boolean
        body: string
      }>(
        `select p.prosecdef as security_definer, pg_get_functiondef(p.oid) as body
           from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = $1
          order by p.oid desc limit 1`,
        [proname],
      )
      expect(row?.security_definer, proname).toBe(true)
      expect(row?.body, proname).toMatch(/billing_require_write\s*\(/)
      expect(row?.body, proname).toMatch(/has_min_role|current_setting\('role'/)
    },
  )

  it('leaves no SECURITY DEFINER write path ungated and unexplained', async () => {
    /*
     * The same derivation the migration performs, repeated as a test so the
     * list cannot drift: anything definer, callable by a signed-in user, that
     * writes a table, must either ask app.billing_require_write or appear in
     * this list with a reason beside it in 20261103100200.
     *
     * 20261103100200 CAN NEVER BE EDITED, so the reasons for anything added
     * since are written in the header of the migration that added it: the two
     * closure actions in 20261108100100, and the re-derivation of the whole
     * "ways out" group against closure in 20261110100500, and
     * mfa_generate_recovery_codes in 20261112100100 and mfa_record_enrolment in
     * 20261112100500 (sign-in security belongs to a person, not an agency, so
     * billing state must never block it), and record_terms_acceptance in
     * 20261112100700 for the same reason: agreeing to the product's terms is a
     * person's act, not an agency's, and a lapsed subscription must never be
     * what stops someone recording it.
     * An entry whose reason
     * is in neither place has no reason, which is the thing this test exists to
     * make visible.
     */
    const exempt = [
      'billing_set_email',
      'notification_dismiss',
      'notification_mark_read',
      'notification_mark_all_read',
      'notification_snooze',
      'notification_preference_set',
      'revoke_team_invitation',
      'remove_team_member',
      'leave_organization',
      'change_team_member_role',
      'transfer_organization_ownership',
      'accept_team_invitation',
      'record_invitation_delivery',
      'create_organization',
      'organization_request_closure',
      'organization_restore',
      'mfa_generate_recovery_codes',
      'mfa_record_enrolment',
      'record_terms_acceptance',
      // Taking an unroadworthy vehicle off the road is a safety obligation, not
      // a commercial one: it only ever makes a fleet smaller, so it cannot be
      // used to work around a lapsed subscription. The reason is written in the
      // header of 20261125130000, which added it. Returning a vehicle to
      // service and resolving a legacy restriction both ask
      // app.billing_require_write, because those put a car back on hire.
      'vehicle_take_off_road',
      // Closing an authorized customer import only ever removes a permission:
      // it is how a manager ends the window early, and it can create nothing.
      // Gating it on the subscription would mean a restricted agency could not
      // withdraw an exception it had already granted, which is the wrong way
      // round. Opening one DOES ask app.billing_require_write, because that is
      // the call that permits a write. The reason is written in the header of
      // 20270113100000, which added both.
      'customer_import_session_close',
      /*
       * Recording that something failed. An agency behind on payment is an
       * agency whose failures still need recording, and a product that
       * stopped watching when an invoice lapsed would go blind exactly when
       * somebody is most likely to be ringing about it. It writes no money,
       * reaches no ledger, and can only increment a counter the agency itself
       * reads. The reason is written in the header of 20270205100000, which
       * added it.
       */
      'record_operational_event',
    ]

    /*
     * The four safety exemptions the owner approved on 2026-11-27 are NOT
     * listed above. They are read from app.billing_exempt_functions, which the
     * migration writes with a reason for each, because a name in an array here
     * is a claim nobody has to justify. An exemption that is not in the table
     * is not an exemption, and this test goes on reporting it.
     *
     * Their restricted-agency behaviour is exercised separately below; being
     * registered is not on its own enough to pass.
     */
    const registered = await db.sql<{ function_name: string; reason: string }>(
      `select function_name, reason from app.billing_exempt_functions order by function_name`,
    )
    expect(
      registered.map((row) => row.function_name),
      'the approved safety exemptions must be registered with a reason',
    ).toEqual(['incident_create', 'incident_update', 'maintenance_create', 'maintenance_start'])
    for (const row of registered) {
      expect(row.reason.trim().length, row.function_name).toBeGreaterThan(20)
    }

    const allExempt = [...exempt, ...registered.map((row) => row.function_name)]

    const rows = await db.sql<{ proname: string }>(
      `
      select p.proname from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prosecdef
        and has_function_privilege('authenticated', p.oid, 'EXECUTE')
        and pg_get_functiondef(p.oid) ~* '\\m(insert\\s+into|update|delete\\s+from)\\s+public\\.'
        and pg_get_functiondef(p.oid) not like '%billing_require_write%'
        and not (
          p.proname = any (array['payment_allocate', 'rental_void_payment', 'financing_void_payment'])
          and pg_get_functiondef(p.oid) like '%billing_may_write%'
        )
        and not (p.proname = any ($1::text[]))
      `,
      [allExempt],
    )
    expect(rows.map((row) => row.proname)).toEqual([])
  })
})

/**
 * The authorization matrix the owner approved on 2026-11-27, exercised rather
 * than asserted.
 *
 * Being named in app.billing_exempt_functions is not evidence that an
 * exemption behaves as approved. These drive the real RPCs against a genuinely
 * restricted agency, through db.asUser, so the role ladder and the billing gate
 * both apply exactly as they would to a request arriving at PostgREST.
 */
describe('the billing authorization matrix', () => {
  let vehicle: string

  beforeEach(async () => {
    await restrict()
    const [row] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Test', 'Matrix', $2, 'EUR', 5000) returning id`,
      [cast.organizationId, `MTX-${(seq += 1).toString().padStart(4, '0')}`],
    )
    vehicle = row!.id
  })

  /** A maintenance record, created by the owner while restricted. */
  async function createMaintenance(): Promise<string> {
    const [row] = await db.asUser(cast.owner, (session) =>
      session.sql<{ id: string }>(
        `select id from public.maintenance_create($1, $2, 'Brake failure', 'brake_service')`,
        [cast.organizationId, vehicle],
      ),
    )
    return row!.id
  }

  describe('still lets a restricted agency record what happened', () => {
    it('reports a breakdown', async () => {
      const id = await createMaintenance()
      expect(id).toBeTruthy()
    })

    it('takes the vehicle off the road by starting the work', async () => {
      // Strictly safety-positive: starting maintenance can only make a fleet
      // smaller, so it cannot be used to keep earning while restricted.
      const id = await createMaintenance()

      const [row] = await db.asUser(cast.owner, (session) =>
        session.sql<{ status: string }>(`select status from public.maintenance_start($1)`, [id]),
      )
      expect(row!.status).toBe('in_progress')
    })

    it('records an accident', async () => {
      const [row] = await db.asUser(cast.owner, (session) =>
        session.sql<{ id: string }>(
          `select id from public.incident_create($1, $2, null, 'vehicle_damage', now(),
                                                 'Car park', 'Rear bumper struck')`,
          [cast.organizationId, vehicle],
        ),
      )
      expect(row!.id).toBeTruthy()
    })

    it('documents that accident afterwards', async () => {
      const [created] = await db.asUser(cast.owner, (session) =>
        session.sql<{ id: string }>(
          `select id from public.incident_create($1, $2, null, 'vehicle_damage', now(),
                                                 'Car park', 'Rear bumper struck')`,
          [cast.organizationId, vehicle],
        ),
      )

      const [updated] = await db.asUser(cast.owner, (session) =>
        session.sql<{ status: string; insurance_claim_reference: string | null }>(
          `select status, insurance_claim_reference from public.incident_update(
             $1, 'vehicle_damage', now(), 'Car park', 'Rear bumper struck, witness found',
             'third_party', null, null, 'Acme Insurance', 'CLM-123', 'in_progress')`,
          [created!.id],
        ),
      )
      expect(updated!.status).toBe('in_progress')
      expect(updated!.insurance_claim_reference).toBe('CLM-123')
    })
  })

  describe('and refuses everything that is not a safety act', () => {
    it('will not complete the maintenance, which puts the car back on hire', async () => {
      const id = await createMaintenance()
      await db.asUser(cast.owner, (session) =>
        session.sql(`select public.maintenance_start($1)`, [id]),
      )

      await db.expectRejection(
        () =>
          db.asUser(cast.owner, (session) =>
            session.sql(`select public.maintenance_complete($1)`, [id]),
          ),
        /no active subscription|read-only/i,
      )
    })

    it('will not cancel the maintenance, which removes the restriction', async () => {
      const id = await createMaintenance()

      await db.expectRejection(
        () =>
          db.asUser(cast.owner, (session) =>
            session.sql(`select public.maintenance_cancel($1, 'changed my mind')`, [id]),
          ),
        /no active subscription|read-only/i,
      )
    })

    it('will not reschedule the maintenance', async () => {
      const id = await createMaintenance()

      await db.expectRejection(
        () =>
          db.asUser(cast.owner, (session) =>
            session.sql(
              `select public.maintenance_reschedule($1, now() + interval '3 days', now() + interval '5 days')`,
              [id],
            ),
          ),
        /no active subscription|read-only/i,
      )
    })

    it('will not set a service plan', async () => {
      const id = await createMaintenance()

      await db.expectRejection(
        () =>
          db.asUser(cast.owner, (session) =>
            session.sql(`select public.maintenance_set_service_plan($1, 180, null, null, null)`, [
              id,
            ]),
          ),
        /no active subscription|read-only/i,
      )
    })

    it('will not resolve an incident', async () => {
      const [created] = await db.asUser(cast.owner, (session) =>
        session.sql<{ id: string }>(
          `select id from public.incident_create($1, $2, null, 'vehicle_damage', now(), null, 'Scratch')`,
          [cast.organizationId, vehicle],
        ),
      )

      await db.expectRejection(
        () =>
          db.asUser(cast.owner, (session) =>
            session.sql(`select public.incident_resolve($1, 'repaired')`, [created!.id]),
          ),
        /no active subscription|read-only/i,
      )
    })

    it('will not resolve an incident through the update path either', async () => {
      // incident_update is exempt, so this is the obvious way to try to walk
      // around the gated incident_resolve. It was already refused before this
      // work and must stay refused, or the exemption becomes the bypass.
      const [created] = await db.asUser(cast.owner, (session) =>
        session.sql<{ id: string }>(
          `select id from public.incident_create($1, $2, null, 'vehicle_damage', now(), null, 'Scratch')`,
          [cast.organizationId, vehicle],
        ),
      )

      await db.expectRejection(
        () =>
          db.asUser(cast.owner, (session) =>
            session.sql(
              `select public.incident_update($1, 'vehicle_damage', now(), null, 'Scratch',
                                             'undetermined', null, null, null, null, 'resolved')`,
              [created!.id],
            ),
          ),
        /use incident_resolve/i,
      )
    })
  })

  /*
   * The owner accepted incident_update's documented limitation -- that it also
   * carries ordinary incident documentation -- on six explicit conditions.
   * Each one is driven here rather than argued from the function source,
   * because an exemption nobody exercises is an exemption nobody has checked.
   */
  describe('and the accepted incident_update limitation stays inside its bounds', () => {
    async function anIncident(): Promise<string> {
      const [row] = await db.asUser(cast.owner, (session) =>
        session.sql<{ id: string }>(
          `select id from public.incident_create($1, $2, null, 'vehicle_damage', now(), null, 'Scratch')`,
          [cast.organizationId, vehicle],
        ),
      )
      return row!.id
    }

    const updateWith = (userId: string, incidentId: string, status: string, claim = 'CLM-1') =>
      db.asUser(userId, (session) =>
        session.sql(
          `select public.incident_update($1, 'vehicle_damage', now(), 'Depot', 'Scratch',
                                         'undetermined', null, null, 'Insurer', $2, $3::public.incident_status)`,
          [incidentId, claim, status],
        ),
      )

    it('1. cannot resolve or close an incident through any status it accepts', async () => {
      const incident = await anIncident()

      // 'resolved' is refused explicitly. The enum holds nothing else that
      // closes an incident, so there is no second door to try.
      await db.expectRejection(
        () => updateWith(cast.owner, incident, 'resolved'),
        /use incident_resolve/i,
      )

      const [labels] = await db.sql<{ statuses: string }>(
        `select string_agg(e.enumlabel, ',' order by e.enumsortorder) as statuses
           from pg_enum e join pg_type t on t.oid = e.enumtypid
          where t.typname = 'incident_status'`,
      )
      expect(labels!.statuses).toBe('open,in_progress,resolved')

      const [row] = await db.sql<{ status: string; resolved_at: Date | null }>(
        `select status, resolved_at from public.incidents where id = $1`,
        [incident],
      )
      expect(row!.status).toBe('open')
      expect(row!.resolved_at).toBeNull()
    })

    it('2. cannot remove a vehicle safety restriction', async () => {
      const incident = await anIncident()
      await db.asUser(cast.owner, (session) =>
        session.sql(`select public.vehicle_take_off_road($1, 'Damaged')`, [vehicle]),
      )
      const statusBefore = await vehicleStatus()

      await updateWith(cast.owner, incident, 'in_progress')

      expect(await vehicleStatus()).toBe(statusBefore)
    })

    it('3. cannot return a vehicle to service', async () => {
      const incident = await anIncident()
      await db.asUser(cast.owner, (session) =>
        session.sql(`select public.vehicle_take_off_road($1, 'Damaged')`, [vehicle]),
      )

      await updateWith(cast.owner, incident, 'in_progress')

      // Still off the road, and the gated route back is still gated.
      expect(await vehicleStatus()).not.toBe('available')
      await db.expectRejection(
        () =>
          db.asUser(cast.owner, (session) =>
            session.sql(`select public.vehicle_return_to_service($1)`, [vehicle]),
          ),
        /no active subscription|read-only/i,
      )
    })

    it('4. cannot mutate a financial record', async () => {
      const incident = await anIncident()
      const [before] = await db.sql<{ expenses: number; items: number; payments: number }>(
        `select (select count(*) from public.expenses where organization_id = $1) as expenses,
                (select count(*) from public.rental_line_items where organization_id = $1) as items,
                (select count(*) from public.payments where organization_id = $1) as payments`,
        [cast.organizationId],
      )

      await updateWith(cast.owner, incident, 'in_progress')

      const [after] = await db.sql<{ expenses: number; items: number; payments: number }>(
        `select (select count(*) from public.expenses where organization_id = $1) as expenses,
                (select count(*) from public.rental_line_items where organization_id = $1) as items,
                (select count(*) from public.payments where organization_id = $1) as payments`,
        [cast.organizationId],
      )
      expect(after).toEqual(before)
    })

    it('5. cannot change the tenant or the vehicle an incident belongs to', async () => {
      const incident = await anIncident()
      const [before] = await db.sql<{
        organization_id: string
        vehicle_id: string | null
        rental_id: string | null
        customer_id: string | null
      }>(
        `select organization_id, vehicle_id, rental_id, customer_id
           from public.incidents where id = $1`,
        [incident],
      )

      await updateWith(cast.owner, incident, 'in_progress')

      const [after] = await db.sql<{
        organization_id: string
        vehicle_id: string | null
        rental_id: string | null
        customer_id: string | null
      }>(
        `select organization_id, vehicle_id, rental_id, customer_id
           from public.incidents where id = $1`,
        [incident],
      )
      // None of these is a parameter of incident_update, and this is the
      // assertion that keeps it that way if somebody adds one.
      expect(after).toEqual(before)
    })

    it('6. does not bypass the role ladder or reach another agency', async () => {
      const incident = await anIncident()

      // A member of another agency is told the incident does not exist rather
      // than that it is not theirs.
      await db.expectRejection(
        () => updateWith(cast.outsider, incident, 'in_progress'),
        /incident not found/i,
      )

      // And a staff member of this agency, who is allowed to document, still
      // cannot reach the resolve path through it.
      await db.expectRejection(
        () => updateWith(cast.staff, incident, 'resolved'),
        /use incident_resolve/i,
      )
    })

    it('and vehicle_take_off_road stays exempt, as the owner required', async () => {
      await db.asUser(cast.owner, (session) =>
        session.sql(`select public.vehicle_take_off_road($1, 'Brake failure')`, [vehicle]),
      )
      expect(await vehicleStatus()).not.toBe('available')
    })

    async function vehicleStatus(): Promise<string> {
      const [row] = await db.sql<{ status: string }>(
        `select status from public.vehicles where id = $1`,
        [vehicle],
      )
      return row!.status
    }
  })

  describe('and the exemptions do not become a role bypass', () => {
    it('still refuses a staff member the manager-only maintenance create', async () => {
      await db.expectRejection(
        () =>
          db.asUser(cast.staff, (session) =>
            session.sql(
              `select public.maintenance_create($1, $2, 'Brake failure', 'brake_service')`,
              [cast.organizationId, vehicle],
            ),
          ),
        /not permitted|not found|permission/i,
      )
    })

    it('still refuses an outsider the exempt incident create', async () => {
      await db.expectRejection(
        () =>
          db.asUser(cast.outsider, (session) =>
            session.sql(
              `select public.incident_create($1, $2, null, 'vehicle_damage', now(), null, 'Scratch')`,
              [cast.organizationId, vehicle],
            ),
          ),
        /not permitted|not found|permission/i,
      )
    })
  })
})
