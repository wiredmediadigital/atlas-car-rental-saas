// @vitest-environment node
/**
 * WP10 — Customer Communications (20261203101200).
 *
 * WHAT THESE ESTABLISH, in the order the work package cares about.
 *
 * THE EVENTS FILL THE QUEUE. Issuing an invoice, taking a payment, starting a
 * hire — each leaves a row saying the customer is owed a message. Triggers
 * rather than calls inside each operation, so a future caller that posts a
 * payment a new way cannot forget.
 *
 * DUPLICATES ARE STRUCTURALLY IMPOSSIBLE. Every enqueue carries a key derived
 * from the thing that happened, unique per agency. A trigger that fires
 * twice, a retried transaction and a scheduler run twice in one day all
 * produce one row. This is asserted by doing those things, not by reading the
 * index definition.
 *
 * A SUPPRESSED MESSAGE IS STILL A ROW. A customer with no address, or who has
 * declined reminders, produces a row that says so. Returning quietly is how
 * an agency ends up believing somebody was told something.
 *
 * AND WHAT A PREFERENCE MAY NOT SILENCE. An invoice and a receipt are what
 * the agency owes the customer. A preference that suppressed those would make
 * the product a way to bill people without telling them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, extendWithAuthoritativeQuote, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let customerId: string
let silentCustomerId: string
let namelessCustomerId: string

let otherOwnerId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2047, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

function asOwner<T>(run: (session: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, run)
}

async function subscribe(orgId: string): Promise<void> {
  await db.sql(`select app.billing_report_platform_state(true, 'test', 'Stripe is configured.')`)
  await db.sql(`select app.billing_replace_catalogue($1::jsonb)`, [
    JSON.stringify([
      {
        plan_key: 'standard',
        display_name: 'Standard',
        stripe_price_id: 'price_test_standard',
        currency: 'USD',
        amount_minor: 4900,
        interval: 'month',
        interval_count: 1,
        mode: 'test',
        sort_order: 0,
      },
    ]),
  ])
  await db.sql(`select app.billing_claim_customer($1, $2, 'test', $3)`, [
    orgId,
    `cus_test_${orgId.slice(0, 8)}`,
    'billing@agency.test',
  ])
  await db.sql(
    `select app.billing_apply_subscription(
       $1, $2, 'test', 'active'::public.stripe_subscription_status, 'price_test_standard',
       'USD', 4900, 'month', 1, 1,
       now() - interval '5 days', now() + interval '25 days',
       false, null, null, null, null, null,
       now(), $3
     )`,
    [`sub_test_${orgId.slice(0, 8)}`, `cus_test_${orgId.slice(0, 8)}`, `evt_${orgId.slice(0, 8)}`],
  )
}

interface RentalOptions {
  customer?: string
  status?: string
  startsInHours?: number
  endsInHours?: number
}

async function makeRental(options: RentalOptions = {}): Promise<string> {
  const period = nextPeriod()
  const startsAt =
    options.startsInHours === undefined
      ? period.startsAt
      : new Date(Date.now() + options.startsInHours * 3_600_000).toISOString()
  const endsAt =
    options.endsInHours === undefined
      ? period.endsAt
      : new Date(Date.now() + options.endsInHours * 3_600_000).toISOString()

  /*
   * A vehicle of its own for every booking.
   *
   * Several of these cases need windows relative to NOW — a pick-up in six
   * hours, a return that was due yesterday — and those overlap each other.
   * The availability constraint is right to refuse that; giving each hire its
   * own car keeps the cases about messages rather than about the calendar.
   */
  seq += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor, odometer)
     values ($1,'Skoda','Octavia',$2,'USD',5000,42000) returning id`,
    [organizationId, `WP10V-${String(seq).padStart(4, '0')}`],
  )

  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model,
        picked_up_at, pickup_odometer)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD',$6::public.rental_status,
             5000,3,0,0,'daily'::public.rental_pricing_model, now(), 42000)
     returning id`,
    [
      organizationId,
      vehicle!.id,
      options.customer ?? customerId,
      startsAt,
      endsAt,
      options.status ?? 'draft',
    ],
  )
  return row!.id
}

async function addCharge(rentalId: string, amountMinor: number) {
  seq += 1
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental','Hire',1,$3,$3,'USD',true,$4)`,
    [organizationId, rentalId, amountMinor, seq],
  )
}

async function messages(rentalId: string) {
  return db.sql<{
    kind: string
    state: string
    to_email: string
    last_detail: string | null
    dedupe_key: string
  }>(
    `select kind::text as kind, state::text as state, to_email, last_detail, dedupe_key
       from public.customer_messages where rental_id = $1 order by created_at, kind`,
    [rentalId],
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp10-owner@example.test',
    fullName: 'Cara Comms',
    organizationName: 'WP10 Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const other = await signUp(db, {
    email: 'wp10-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'WP10 Other Agency',
    currency: 'USD',
  })
  otherOwnerId = other.userId

  await subscribe(organizationId)
  await subscribe(other.organizationId!)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name, email)
     values ($1,'individual','Noor','Haddad','noor@example.test') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [silent] = await db.sql<{ id: string }>(
    `insert into public.customers
       (organization_id, customer_type, first_name, last_name, email, reminders_opted_out_at)
     values ($1,'individual','Quiet','Customer','quiet@example.test', now()) returning id`,
    [organizationId],
  )
  silentCustomerId = silent!.id

  const [nameless] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','No','Address') returning id`,
    [organizationId],
  )
  namelessCustomerId = nameless!.id
})

afterAll(async () => {
  await db?.close()
})

describe('the events that owe a customer a message', () => {
  it('confirms a booking when it is reserved', async () => {
    const rentalId = await makeRental()
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    const queued = await messages(rentalId)
    expect(queued.map((row) => row.kind)).toContain('booking_confirmed')
    expect(queued[0]!.to_email).toBe('noor@example.test')
    expect(queued[0]!.state).toBe('pending')
  })

  it('follows the hire through to completion', async () => {
    const rentalId = await makeRental({ status: 'reserved' })
    await db.sql(`update public.rentals set status = 'active' where id = $1`, [rentalId])
    // Completing needs a recorded return, as it should: the status machine is
    // not something these cases get to skip.
    await db.sql(
      `update public.rentals set returned_at = now(), return_odometer = 42500 where id = $1`,
      [rentalId],
    )
    await db.sql(`update public.rentals set status = 'completed' where id = $1`, [rentalId])

    const kinds = (await messages(rentalId)).map((row) => row.kind)
    expect(kinds).toContain('rental_started')
    expect(kinds).toContain('rental_completed')
  })

  it('sends the invoice when it is issued, not when it is drafted', async () => {
    const rentalId = await makeRental({ status: 'reserved' })
    await addCharge(rentalId, 15_000)
    await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])

    await db.sql(`select id from public.rental_invoice_draft($1)`, [rentalId])
    expect((await messages(rentalId)).map((row) => row.kind)).not.toContain('invoice_issued')

    await db.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId])
    const queued = await messages(rentalId)
    const invoice = queued.find((row) => row.kind === 'invoice_issued')
    expect(invoice).toBeDefined()
    expect(invoice!.state).toBe('pending')
  })

  it('receipts money received against a booking', async () => {
    const rentalId = await makeRental({ status: 'reserved' })
    await addCharge(rentalId, 15_000)
    await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])

    await asOwner((session) =>
      session.sql(`select public.rental_record_payment($1, 5000, 'inbound', 'rental_charge')`, [
        rentalId,
      ]),
    )

    const receipt = (await messages(rentalId)).find((row) => row.kind === 'payment_receipt')
    expect(receipt).toBeDefined()
  })

  it('does not receipt a deposit, which is the customer’s own money held', async () => {
    const rentalId = await makeRental({ status: 'reserved' })
    await asOwner((session) =>
      session.sql(`select public.rental_record_payment($1, 20000, 'inbound', 'deposit')`, [
        rentalId,
      ]),
    )

    expect((await messages(rentalId)).map((row) => row.kind)).not.toContain('payment_receipt')
  })

  it('confirms an extension, and confirms a second one separately', async () => {
    const rentalId = await makeRental({ status: 'reserved' })
    await addCharge(rentalId, 15_000)

    const [rental] = await db.sql<{ ends_at: string }>(
      `select ends_at from public.rentals where id = $1`,
      [rentalId],
    )
    const once = new Date(new Date(rental!.ends_at).getTime() + DAY).toISOString()
    const twice = new Date(new Date(rental!.ends_at).getTime() + 2 * DAY).toISOString()

    await asOwner((session) =>
      extendWithAuthoritativeQuote(session, rentalId, once, 5000, 'A day more'),
    )
    await asOwner((session) =>
      extendWithAuthoritativeQuote(session, rentalId, twice, 5000, 'Another'),
    )

    const extensions = (await messages(rentalId)).filter((row) => row.kind === 'rental_extended')
    // The extension count is in the key, so the second extension is a second
    // message rather than a duplicate of the first.
    expect(extensions).toHaveLength(2)
  })
})

describe('customer last returned date', () => {
  it('uses only a recorded return timestamp and does not substitute the scheduled rental end', async () => {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Actual', 'Return') returning id`,
      [organizationId],
    )
    const rentalId = await makeRental({ status: 'active', customer: customer!.id })
    const returnedAt = '2026-12-15T12:00:00.000Z'
    await db.sql(`update public.rentals set returned_at = $2::timestamptz where id = $1`, [
      rentalId,
      returnedAt,
    ])

    const [recorded] = await db.sql<{ returned_at: string; ends_at: string }>(
      `select returned_at, ends_at from public.rentals where id = $1`,
      [rentalId],
    )
    const [actual] = await asOwner((session) =>
      session.sql<{ customer_last_returned_at: string }>(
        `select public.customer_last_returned_at($1) as customer_last_returned_at`,
        [customer!.id],
      ),
    )
    const actualReturn = new Date(actual!.customer_last_returned_at).toISOString()
    expect(actualReturn).toBe(new Date(recorded!.returned_at).toISOString())
    expect(actualReturn).not.toBe(new Date(recorded!.ends_at).toISOString())
  })

  it('returns null when no actual return is recorded', async () => {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Never', 'Returned') returning id`,
      [organizationId],
    )
    await makeRental({ customer: customer!.id, status: 'completed' })
    const [actual] = await asOwner((session) =>
      session.sql<{ customer_last_returned_at: string | null }>(
        `select public.customer_last_returned_at($1) as customer_last_returned_at`,
        [customer!.id],
      ),
    )
    expect(actual?.customer_last_returned_at).toBeNull()
  })
})

describe('whether the customer still has a vehicle', () => {
  async function activeReturnedAt(customer: string): Promise<string | null> {
    const [row] = await asOwner((session) =>
      session.sql<{ returned_at: string | null }>(
        `select public.customer_active_rental_returned_at($1) as returned_at`,
        [customer],
      ),
    )
    return row?.returned_at ?? null
  }

  async function newCustomer(first: string, last: string): Promise<string> {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, $2, $3) returning id`,
      [organizationId, first, last],
    )
    return customer!.id
  }

  it('says nothing is back while the only vehicle is still out', async () => {
    const customer = await newCustomer('Still', 'Out')
    await makeRental({ status: 'active', customer })
    expect(await activeReturnedAt(customer)).toBeNull()
  })

  it('reports the return once the vehicle is back and completion is pending', async () => {
    const customer = await newCustomer('Back', 'Pending')
    const rentalId = await makeRental({ status: 'active', customer })
    const returnedAt = '2026-12-16T09:30:00.000Z'
    await db.sql(`update public.rentals set returned_at = $2::timestamptz where id = $1`, [
      rentalId,
      returnedAt,
    ])
    const actual = await activeReturnedAt(customer)
    expect(actual).not.toBeNull()
    expect(new Date(actual!).toISOString()).toBe(returnedAt)
  })

  it('does not let a returned vehicle conceal another that is still out', async () => {
    // The ordering puts a not-yet-returned rental first precisely so the
    // interface keeps saying "renting" while the customer still has a car.
    const customer = await newCustomer('Two', 'Cars')
    const returned = await makeRental({ status: 'active', customer })
    await db.sql(
      `update public.rentals set returned_at = '2026-12-16T09:30:00.000Z'::timestamptz
        where id = $1`,
      [returned],
    )
    await makeRental({ status: 'active', customer })
    expect(await activeReturnedAt(customer)).toBeNull()
  })

  it('says nothing is back when the customer has no active rental at all', async () => {
    const customer = await newCustomer('No', 'Rental')
    await makeRental({ status: 'completed', customer })
    expect(await activeReturnedAt(customer)).toBeNull()
  })
})

describe('a deposit going back', () => {
  /** A booking with a deposit taken and an authorized release against it. */
  async function withHeldDeposit(customer = customerId) {
    const rentalId = await makeRental({ customer, status: 'reserved' })
    await asOwner((session) =>
      session.sql(`select public.rental_record_payment($1, 20000, 'inbound', 'deposit')`, [
        rentalId,
      ]),
    )
    const releaseId = await asOwner(async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `select id from public.rental_authorize_deposit_release($1, 20000, 'Returned clean')`,
        [rentalId],
      )
      return row!.id
    })
    return { rentalId, releaseId }
  }

  it('says nothing while the release is only authorized', async () => {
    const { rentalId } = await withHeldDeposit()

    /*
     * An authorization is a decision, not a transfer, and it can still be
     * cancelled. Telling a customer their deposit has been released at the
     * moment somebody decided it should be is telling them about an intention.
     */
    expect((await messages(rentalId)).map((row) => row.kind)).not.toContain('deposit_released')
  })

  it('tells the customer once the money actually goes', async () => {
    const { rentalId, releaseId } = await withHeldDeposit()

    await asOwner((session) =>
      session.sql(`select id from public.rental_settle_deposit_release($1, 'bank_transfer')`, [
        releaseId,
      ]),
    )

    const released = (await messages(rentalId)).find((row) => row.kind === 'deposit_released')
    expect(released).toBeDefined()
    expect(released!.state).toBe('pending')
  })

  it('does not also receipt it, because a refund is not a payment they made', async () => {
    const { rentalId, releaseId } = await withHeldDeposit()
    await asOwner((session) =>
      session.sql(`select id from public.rental_settle_deposit_release($1, 'bank_transfer')`, [
        releaseId,
      ]),
    )

    const kinds = (await messages(rentalId)).map((row) => row.kind)
    expect(kinds).toContain('deposit_released')
    expect(kinds).not.toContain('payment_receipt')
  })

  it('queues one message however many times the settlement is written', async () => {
    const { rentalId, releaseId } = await withHeldDeposit()

    await asOwner((session) =>
      session.sql(`select id from public.rental_settle_deposit_release($1, 'bank_transfer')`, [
        releaseId,
      ]),
    )
    // The trigger fires on the transition, so a second write of the same
    // settlement — a retry, a touched row — produces nothing new.
    await db.sql(
      `update public.rental_deposit_releases set settled_at = settled_at where id = $1`,
      [releaseId],
    )

    const released = (await messages(rentalId)).filter((row) => row.kind === 'deposit_released')
    expect(released).toHaveLength(1)
  })

  it('leaves no message kind that nothing can produce', async () => {
    /*
     * The defect this closes was a kind that was defined, rendered and tested
     * — and had no trigger behind it. A kind that can never be queued is not a
     * deferred decision; it is a gap with a comment over it.
     */
    const [row] = await db.sql<{ unreachable: string[] }>(
      `select array(
         select e.enumlabel::text
           from pg_enum e join pg_type t on t.oid = e.enumtypid
          where t.typname = 'customer_message_kind'
            and not exists (
              select 1 from pg_proc p
               join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'app'
                and pg_get_functiondef(p.oid) like '%''' || e.enumlabel || '''%'
            )
         order by e.enumlabel
       ) as unreachable`,
    )
    expect(row!.unreachable).toEqual([])
  })
})

describe('saying a thing once', () => {
  it('queues one message however many times the same event is enqueued', async () => {
    const rentalId = await makeRental({ status: 'reserved' })

    /*
     * The enqueue itself, called three times with the key its trigger would
     * build. The status machine will not let a hire go back to reserved and
     * forward again — correctly — so the replay is exercised where it
     * actually has to hold: at the enqueue, which is what a trigger firing
     * twice or a retried transaction reaches.
     */
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await db.sql(
        `select app.enqueue_customer_message(
           $1::uuid, $2::uuid, $3::uuid, 'rental_started', 'rental_started:' || $4, '{}'::jsonb)`,
        [organizationId, customerId, rentalId, rentalId],
      )
    }

    const started = (await messages(rentalId)).filter((row) => row.kind === 'rental_started')
    expect(started).toHaveLength(1)
  })

  it('queues one reminder however many times the scheduler runs', async () => {
    const rentalId = await makeRental({ status: 'reserved', startsInHours: 6, endsInHours: 72 })

    await db.sql(`select app.enqueue_due_customer_reminders($1)`, [organizationId])
    await db.sql(`select app.enqueue_due_customer_reminders($1)`, [organizationId])
    await db.sql(`select app.enqueue_due_customer_reminders($1)`, [organizationId])

    const reminders = (await messages(rentalId)).filter((row) => row.kind === 'pickup_reminder')
    expect(reminders).toHaveLength(1)
  })

  it('reminds about an overdue hire once a day, not once an hour', async () => {
    const rentalId = await makeRental({ status: 'active', startsInHours: -72, endsInHours: -24 })

    await db.sql(`select app.enqueue_due_customer_reminders($1)`, [organizationId])
    await db.sql(`select app.enqueue_due_customer_reminders($1)`, [organizationId])

    const overdue = (await messages(rentalId)).filter((row) => row.kind === 'rental_overdue')
    expect(overdue).toHaveLength(1)
    // The day is in the key, which is what makes a second run harmless and a
    // run tomorrow a second message.
    expect(overdue[0]!.dedupe_key).toMatch(/^rental_overdue:.*:\d{4}-\d{2}-\d{2}$/)
  })
})

describe('what a customer may decline, and what they may not', () => {
  it('suppresses a reminder for somebody who asked not to have them', async () => {
    const rentalId = await makeRental({
      customer: silentCustomerId,
      status: 'reserved',
      startsInHours: 6,
      endsInHours: 72,
    })

    await db.sql(`select app.enqueue_due_customer_reminders($1)`, [organizationId])

    const reminder = (await messages(rentalId)).find((row) => row.kind === 'pickup_reminder')
    expect(reminder?.state).toBe('suppressed')
    // Recorded, not dropped. Silently not sending is how an agency ends up
    // believing a customer was told something.
    expect(reminder?.last_detail).toMatch(/asked not to receive reminders/i)
  })

  it('still sends them their invoice', async () => {
    const rentalId = await makeRental({ customer: silentCustomerId, status: 'reserved' })
    await addCharge(rentalId, 9_000)
    await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
    await db.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId])

    const invoice = (await messages(rentalId)).find((row) => row.kind === 'invoice_issued')
    // A preference that silenced this would make the product a way to bill
    // people without telling them.
    expect(invoice?.state).toBe('pending')
  })

  it('records a message to a customer with no address, rather than losing it', async () => {
    const rentalId = await makeRental({ customer: namelessCustomerId })
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    const queued = (await messages(rentalId)).find((row) => row.kind === 'booking_confirmed')
    expect(queued?.state).toBe('suppressed')
    expect(queued?.last_detail).toMatch(/No email address/i)
  })
})

describe('sending, failing and trying again', () => {
  it('hands a claimed message to one sender only', async () => {
    const rentalId = await makeRental()
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    const first = await db.sql<{ id: string }>(`select id from app.customer_messages_claim(50)`)
    const second = await db.sql<{ id: string }>(`select id from app.customer_messages_claim(50)`)

    const claimedTwice = first.filter((row) => second.some((other) => other.id === row.id))
    // The claim pushes the next attempt out of the way, so a sender that dies
    // does not have its work picked up a second later.
    expect(claimedTwice).toHaveLength(0)
  })

  it('counts the attempt before the send, not after', async () => {
    const rentalId = await makeRental()
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    const [claimed] = await db.sql<{ id: string; attempts: number }>(
      `select id, attempts from app.customer_messages_claim(1)`,
    )
    // A process that dies mid-send must not leave a row that looks untried,
    // because that row would be sent forever.
    expect(claimed!.attempts).toBeGreaterThanOrEqual(1)
  })

  it('backs off after a failure and gives up after five', async () => {
    const rentalId = await makeRental()
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    const [message] = await db.sql<{ id: string }>(
      `select id from public.customer_messages where rental_id = $1 limit 1`,
      [rentalId],
    )

    let state = ''
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await db.sql(`update public.customer_messages set next_attempt_at = now() where id = $1`, [
        message!.id,
      ])
      await db.sql(`select id from app.customer_messages_claim(50)`)
      const [row] = await db.sql<{ state: string }>(
        `select state::text as state
           from app.customer_message_record_outcome($1, false, 'The provider refused it.')`,
        [message!.id],
      )
      state = row!.state
    }

    // A queue that retries forever is a queue nobody looks at.
    expect(state).toBe('abandoned')
  })

  it('records a send, and stops retrying it', async () => {
    const rentalId = await makeRental()
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    const [message] = await db.sql<{ id: string }>(
      `select id from public.customer_messages where rental_id = $1 limit 1`,
      [rentalId],
    )

    const [row] = await db.sql<{ state: string; sent_at: string | null }>(
      `select state::text as state, sent_at
         from app.customer_message_record_outcome($1, true, 'Accepted by the provider.')`,
      [message!.id],
    )
    expect(row!.state).toBe('sent')
    expect(row!.sent_at).not.toBeNull()

    await db.sql(`select id from app.customer_messages_claim(50)`)
    const [after] = await db.sql<{ state: string }>(
      `select state::text as state from public.customer_messages where id = $1`,
      [message!.id],
    )
    expect(after!.state).toBe('sent')
  })
})

describe('the boundaries this must not move', () => {
  it('shows another agency nothing', async () => {
    const rentalId = await makeRental()
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    await db.asUser(otherOwnerId, async (session) => {
      const rows = await session.sql(
        `select 1 from public.customer_message_log where rental_id = $1`,
        [rentalId],
      )
      expect(rows).toHaveLength(0)
    })
  })

  it('lets the agency read its own log', async () => {
    const rentalId = await makeRental()
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    await asOwner(async (session) => {
      const rows = await session.sql<{ customer_name: string; is_reminder: boolean }>(
        `select customer_name, is_reminder from public.customer_message_log where rental_id = $1`,
        [rentalId],
      )
      expect(rows.length).toBeGreaterThan(0)
      expect(rows[0]!.customer_name).toBe('Noor Haddad')
      expect(rows[0]!.is_reminder).toBe(false)
    })
  })

  it('exposes to the sender exactly what the sender calls, and no more', async () => {
    /*
     * PostgREST exposes `public` alone. A function that lives only in `app` is
     * one the Edge Function gets a 404 for — which reads as a missing
     * deployment rather than a missing grant, and is the kind of thing nobody
     * finds until the queue has been quietly full for a week.
     */
    const [row] = await db.sql<{
      enqueue: boolean
      claim: boolean
      record: boolean
      staff_claim: boolean
    }>(
      `select
         has_function_privilege(
           'service_role','public.enqueue_due_customer_reminders(uuid)','execute'
         ) as enqueue,
         has_function_privilege(
           'service_role','public.customer_messages_claim(integer)','execute'
         ) as claim,
         has_function_privilege(
           'service_role','public.customer_message_record_outcome(uuid, boolean, text)','execute'
         ) as record,
         has_function_privilege(
           'authenticated','public.customer_messages_claim(integer)','execute'
         ) as staff_claim`,
    )
    expect(row!.enqueue).toBe(true)
    expect(row!.claim).toBe(true)
    expect(row!.record).toBe(true)
    // Sending is the scheduler's job. A signed-in member who could claim work
    // would take it away from the sender.
    expect(row!.staff_claim).toBe(false)
  })

  it('lets no client queue, edit or delete a message', async () => {
    const [row] = await db.sql<{
      ins: boolean
      upd: boolean
      del: boolean
      anon_read: boolean
      claim: boolean
    }>(
      `select
         has_table_privilege('authenticated','public.customer_messages','insert') as ins,
         has_table_privilege('authenticated','public.customer_messages','update') as upd,
         has_table_privilege('authenticated','public.customer_messages','delete') as del,
         has_table_privilege('anon','public.customer_messages','select') as anon_read,
         has_function_privilege(
           'authenticated','app.customer_messages_claim(integer)','execute'
         ) as claim`,
    )
    expect(row!.ins).toBe(false)
    expect(row!.upd).toBe(false)
    expect(row!.del).toBe(false)
    expect(row!.anon_read).toBe(false)
    // Sending is the scheduler's job. A signed-in user who could claim work
    // would take it away from the sender.
    expect(row!.claim).toBe(false)
  })

  it('survives the customer it names being deleted', async () => {
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name, email)
       values ($1,'individual','Short','Lived','short@example.test') returning id`,
      [organizationId],
    )
    const rentalId = await makeRental({ customer: customer!.id })
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    /*
     * The composite foreign key nulls ONE named column, not every referencing
     * one. Without the column list PostgreSQL would try to null
     * `organization_id` too, which is `not null` — so this delete would fail
     * with a constraint violation from a table nobody was looking at.
     */
    await db.sql(`delete from public.rentals where id = $1`, [rentalId])
    await db.sql(`delete from public.customers where id = $1`, [customer!.id])

    const [row] = await db.sql<{ organization_id: string; customer_id: string | null }>(
      `select organization_id, customer_id from public.customer_messages
        where dedupe_key = 'booking_confirmed:' || $1`,
      [rentalId],
    )
    // The record of what was said survives, and still belongs to the agency.
    expect(row!.customer_id).toBeNull()
    expect(row!.organization_id).toBe(organizationId)
  })

  it('keeps the account purge emptying what WP10 added', async () => {
    const [row] = await db.sql<{ listed: boolean }>(
      `select 'customer_messages' = any(app.organization_purge_tables()) as listed`,
    )
    expect(row!.listed).toBe(true)
  })
})
