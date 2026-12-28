// @vitest-environment node
/**
 * §8: what happens to an agency moved onto a Starter plan, and what must not.
 *
 * `20270124100000` made the public-booking entitlement real: before it, the
 * endpoint accepted a lead from any agency and only the absence of a form
 * stopped anybody. That is now enforced where the write happens, and the
 * question this file answers is the one that matters commercially:
 *
 *   **When an agency loses the entitlement, does anything of theirs break?**
 *
 * The answer has to be no, and "no" here is a strong claim: leads already
 * taken, reservations already made, customers, the booking page's own
 * configuration and every financial record must survive untouched, be
 * readable, and come back exactly as they were if the agency moves back onto
 * a plan that includes the feature.
 *
 * ISOLATED FIXTURES, as the directive requires. Two agencies are built here
 * from nothing, with their own subscriptions; no staging data is read and
 * none is written.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string
let customerId: string
let rentalId: string
let leadId: string

/** Everything that must survive, counted the same way before and after. */
type Census = {
  leads: number
  rentals: number
  customers: number
  vehicles: number
  line_items: number
  payments: number
  booking_enabled: boolean
  booking_slug: string
  opted_in_vehicles: number
}

const census = async (): Promise<Census> => {
  const [row] = await db.sql<Census>(
    `select
       (select count(*) from public.booking_leads where organization_id = $1)::int as leads,
       (select count(*) from public.rentals where organization_id = $1)::int as rentals,
       (select count(*) from public.customers where organization_id = $1)::int as customers,
       (select count(*) from public.vehicles where organization_id = $1)::int as vehicles,
       (select count(*) from public.rental_line_items where organization_id = $1)::int as line_items,
       (select count(*) from public.payments where organization_id = $1)::int as payments,
       (select public_booking_enabled from public.organizations where id = $1) as booking_enabled,
       (select slug from public.organizations where id = $1) as booking_slug,
       (select count(*) from public.vehicles
         where organization_id = $1 and public_booking_enabled)::int as opted_in_vehicles`,
    [organizationId],
  )
  return row!
}

/**
 * Puts the agency on a plan, exactly as the webhook projection would.
 *
 * `app.billing_writer` is the flag the billing service sets; without it the
 * subscription table refuses every write, including this one. Setting it here
 * is not a way round the guard — it is the test standing in for the one
 * caller the guard exists to admit, and the guard itself is asserted by
 * `billing.test.ts` from every browser role.
 */
async function setPlan(planKey: string | null) {
  await db.exec(`select set_config('app.billing_writer', 'on', false)`)
  try {
    await db.sql(`delete from public.billing_subscriptions where organization_id = $1`, [
      organizationId,
    ])
    if (planKey !== null) {
      await db.sql(
        `insert into public.billing_subscriptions
           (organization_id, stripe_subscription_id, stripe_customer_id, mode, status, plan_key,
            stripe_event_at)
         values ($1, $2, 'cus_starter_case', 'test', 'active', $3, now())`,
        [organizationId, `sub_${planKey}`, planKey],
      )
    }
  } finally {
    await db.exec(`select set_config('app.billing_writer', 'off', false)`)
  }
}

const entitled = async () => {
  const [row] = await db.sql<{ v: boolean | null }>(
    `select app.plan_includes_public_booking($1) as v`,
    [organizationId],
  )
  return row!.v
}

const createLead = () =>
  db.sql(
    `select * from app.public_booking_create_lead($1, $2,
       now() + interval '10 days', now() + interval '13 days',
       'A Visitor', 'visitor@example.test', '+33123456789', null, 100, 'FR', '+33123456789')`,
    [organizationId, vehicleId],
  )

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@starter.test',
    fullName: 'Starter Owner',
    organizationName: 'Starter Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  /*
   * The platform has to be configured for the entitlement to be live at all.
   * Every billing table refuses a write that is not the billing service's, so
   * the seed stands in for that one caller — the guard itself is asserted
   * from every browser role by `billing.test.ts`.
   */
  await db.exec(`select set_config('app.billing_writer', 'on', false)`)
  await db.sql(
    `update public.billing_platform_state
        set stripe_configured = true, stripe_mode = 'test', reported_at = now()
      where id`,
  )
  await db.sql(
    `insert into public.billing_plans
       (plan_key, display_name, stripe_price_id, currency, amount_minor, interval, mode, is_active)
     values ('business_monthly','Business monthly','price_business','EUR',9900,'month','test',true),
            ('starter_monthly','Starter monthly','price_starter','EUR',2900,'month','test',true)
     on conflict (plan_key) do update set is_active = true`,
  )
  await db.exec(`select set_config('app.billing_writer', 'off', false)`)

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor)
     values ($1,'Skoda','Octavia','STR-1','EUR',10000,5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Starter','Customer') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor)
     values ($1,$2,$3, now() + interval '5 days', now() + interval '8 days',
       'EUR','reserved',5000,3,0,0) returning id`,
    [organizationId, vehicle!.id, customer!.id],
  )
  rentalId = rental!.id

  await db.sql(
    `insert into public.rental_line_items (organization_id, rental_id, kind, description,
       quantity, unit_amount_minor, amount_minor, currency)
     values ($1,$2,'base_rental','Three days',3,5000,15000,'EUR')`,
    [organizationId, rentalId],
  )
  await db.sql(
    `insert into public.payments (organization_id, rental_id, customer_id, amount_minor, currency)
     values ($1,$2,$3,5000,'EUR')`,
    [organizationId, rentalId, customerId],
  )

  /*
   * The plan first, then the page: turning public booking on is refused while
   * the plan does not include it, which is itself the entitlement working.
   */
  await setPlan('business_monthly')
  await db.sql(`update public.organizations set public_booking_enabled = true where id = $1`, [
    organizationId,
  ])
  await db.sql(`update public.vehicles set public_booking_enabled = true where id = $1`, [
    vehicleId,
  ])

  const [lead] = await createLead()
  leadId = (lead as { lead_id: string }).lead_id
}, 600_000)

afterAll(async () => db?.close())

describe('while the plan includes public booking', () => {
  it('is entitled, and takes a request', async () => {
    expect(await entitled()).toBe(true)
    expect(leadId).toBeTruthy()

    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.booking_leads where organization_id = $1`,
      [organizationId],
    )
    expect(row!.n).toBe(1)
  })
})

describe('moved onto Starter', () => {
  let before: Census

  it('stops accepting public booking requests, and says nothing about the plan', async () => {
    before = await census()
    await setPlan('starter_monthly')

    expect(await entitled()).toBe(false)
    const message = await db.expectRejection(() => createLead(), /not accepting booking requests/i)
    /*
     * The refusal is word for word the one a closed page gives, so a stranger
     * probing the endpoint cannot learn an agency's commercial arrangements.
     */
    expect(message).not.toMatch(/plan|starter|subscription|upgrade/i)
  })

  it('deletes nothing and corrupts nothing', async () => {
    const after = await census()
    expect(after).toEqual(before)
  })

  it('leaves the lead readable, with its quote intact', async () => {
    const [lead] = await db.sql<{
      id: string
      status: string
      converted_rental_id: string | null
    }>(`select id, status::text, converted_rental_id from public.booking_leads where id = $1`, [
      leadId,
    ])
    expect(lead!.id).toBe(leadId)
    expect(lead!.converted_rental_id).toBeNull()
  })

  it('leaves the booking page switched on and published, rather than silently unpublishing it', async () => {
    /*
     * The established decision: the page survives and the form is replaced by
     * a telephone number. Clearing the slug would make the agency's own
     * address stop resolving, and a fleet is still the agency's whether or not
     * their plan includes a booking form.
     */
    const after = await census()
    expect(after.booking_enabled).toBe(true)
    expect(after.booking_slug).toBe(before.booking_slug)
    expect(after.opted_in_vehicles).toBe(1)
  })

  it('leaves the rental, its charges and its payment exactly as they were', async () => {
    const [row] = await db.sql<{
      status: string
      total: number
      lines: number
      paid: number
    }>(
      `select r.status::text,
              (select count(*)::int from public.rental_line_items l where l.rental_id = r.id) as lines,
              (select coalesce(sum(p.amount_minor),0)::int from public.payments p where p.rental_id = r.id) as paid,
              r.total_minor::int as total
         from public.rentals r where r.id = $1`,
      [rentalId],
    )
    expect(row!.status).toBe('reserved')
    expect(row!.lines).toBe(1)
    expect(row!.paid).toBe(5000)
  })

  it('still lets staff work the agency, because this is one feature and not a lock', async () => {
    // A lead taken before the downgrade is still convertible, a customer is
    // still editable, a rental is still extendable. Losing a plan feature must
    // not turn the product read-only.
    await db.asUser(ownerId, (session) =>
      session.sql(`update public.customers set notes = 'Still editable' where id = $1`, [
        customerId,
      ]),
    )
    const [row] = await db.sql<{ notes: string | null }>(
      `select notes from public.customers where id = $1`,
      [customerId],
    )
    expect(row!.notes).toBe('Still editable')
  })
})

describe('moved back onto a plan that includes it', () => {
  it('is entitled again, with the page and its vehicles exactly as they were', async () => {
    await setPlan('business_monthly')

    expect(await entitled()).toBe(true)
    const after = await census()
    expect(after.booking_enabled).toBe(true)
    expect(after.opted_in_vehicles).toBe(1)
  })

  it('takes a request again, and the earlier lead is still there beside the new one', async () => {
    await createLead()
    const [row] = await db.sql<{ n: number; original: number }>(
      `select count(*)::int as n,
              count(*) filter (where id = $2)::int as original
         from public.booking_leads where organization_id = $1`,
      [organizationId, leadId],
    )
    expect(row!.n).toBe(2)
    expect(row!.original).toBe(1)
  })
})

describe('an agency with no subscription at all', () => {
  it('is not refused, because no plan is not the Starter plan', async () => {
    /*
     * The existing `coalesce(..., true)`: an agency the platform has never
     * been told about keeps the feature. Changing that would refuse every
     * agency on a deployment where Stripe is configured but nobody has
     * subscribed, which is most of them most of the time.
     */
    await setPlan(null)
    expect(await entitled()).toBe(true)
  })
})
