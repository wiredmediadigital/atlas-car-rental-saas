// @vitest-environment node
/**
 * The authorization boundary on invoice numbering (20261231100000).
 *
 * THE DEFECT THIS CLOSES. `app.assign_invoice_number(uuid, invoice_kind)` is
 * SECURITY DEFINER and granted to `authenticated`, and it took the agency as
 * an argument without ever asking whether the caller belonged to it. Its first
 * statement increments that agency's statutory counter and returns its number
 * prefix, and a definer function does not consult the policies that otherwise
 * keep one agency out of another's settings row. While the `app` schema was
 * exposed through PostgREST, that was a cross-tenant write primitive.
 *
 * WHY THE GRANT STAYS. Every legitimate caller -- rental_invoice_issue,
 * rental_credit_note_issue and rental_credit_allocate -- is SECURITY INVOKER,
 * so the signed-in role is the one whose EXECUTE privilege is checked.
 * Revoking the grant would stop invoice issuance outright. The check therefore
 * lives inside the function, and these tests exist to hold both halves at
 * once: the refusal is real, and nothing that should work stopped working.
 *
 * GENUINE CONCURRENCY IS NOT TESTED HERE and cannot be: PGlite has a single
 * connection, so two sessions cannot contend for the counter row. Contention
 * lives in `supabase/tests/concurrency/invoice-numbering.concurrency.test.ts`
 * against a real PostgreSQL. What is held here is the property that survives
 * on one connection -- consecutive issues never share a number, and the
 * counter moves exactly once per document.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let customerId: string
let vehicleId: string

let otherOwnerId: string
let otherOrganizationId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2047, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

/** The agency pays, so the restricted-agency control is not what is under test. */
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

async function makeRental(amountMinor = 15_000): Promise<string> {
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',
             5000,3,0,0,'daily'::public.rental_pricing_model)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
  )
  await addCharge(row!.id, amountMinor)
  return row!.id
}

async function addCharge(rentalId: string, amountMinor: number): Promise<void> {
  seq += 1
  await db.sql(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity,
        unit_amount_minor, amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,'base_rental'::public.rental_charge_kind,$3,1,$4,$4,'USD',true,$5)`,
    [organizationId, rentalId, `Charge ${seq}`, amountMinor, seq],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
}

interface Counters {
  invoice_number_next: number
  credit_note_next: number
}

async function counters(orgId = organizationId): Promise<Counters> {
  const [row] = await db.sql<Counters>(
    `select invoice_number_next::int as invoice_number_next,
            credit_note_next::int as credit_note_next
       from public.organization_settings where organization_id = $1`,
    [orgId],
  )
  return row!
}

/** Issues as a signed-in staff member, which is the product's own path. */
async function issueAsStaff(rentalId: string, key: string | null = null): Promise<string> {
  const [row] = await db.asUser(staffId, (s) =>
    s.sql<{ document_number: string }>(
      `select document_number from public.rental_invoice_issue($1, $2::uuid)`,
      [rentalId, key],
    ),
  )
  return row!.document_number
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'numbering-owner@example.test',
    fullName: 'Ola Numbering',
    organizationName: 'Numbering Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, {
    email: 'numbering-manager@example.test',
    fullName: 'Max Manager',
  })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, {
    email: 'numbering-staff@example.test',
    fullName: 'Sam Staff',
  })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'numbering-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'Other Numbering Agency',
    currency: 'USD',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!

  await subscribe(organizationId)
  await subscribe(otherOrganizationId)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers
       (organization_id, customer_type, first_name, last_name, email)
     values ($1,'individual','Dana','Okafor','dana-numbering@example.test')
     returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, model_year, registration_plate, currency, daily_rate_minor)
     values ($1,'Toyota','Corolla',2024,'NUM-0001','USD',5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 240_000)

afterAll(async () => {
  await db?.close()
})

describe('the boundary on app.assign_invoice_number', () => {
  it('lets a staff member of the agency take a number for their own agency', async () => {
    const before = await counters()
    const [row] = await db.asUser(staffId, (s) =>
      s.sql<{ number: string }>(
        `select app.assign_invoice_number($1, 'invoice'::public.invoice_kind) as number`,
        [organizationId],
      ),
    )
    expect(row!.number).toBe(`INV-${String(before.invoice_number_next).padStart(5, '0')}`)
    expect((await counters()).invoice_number_next).toBe(before.invoice_number_next + 1)
  })

  it('refuses a signed-in member of another agency, and burns no number', async () => {
    const before = await counters()

    await db.asUser(otherOwnerId, async (s) => {
      await s.expectRejection(
        () =>
          s.sql(`select app.assign_invoice_number($1, 'invoice'::public.invoice_kind)`, [
            organizationId,
          ]),
        /cannot issue a document for this agency/i,
      )
    })

    expect(await counters()).toEqual(before)
  })

  it('refuses a cross-tenant attempt on the credit-note counter too', async () => {
    const before = await counters()

    await db.asUser(otherOwnerId, async (s) => {
      await s.expectRejection(
        () =>
          s.sql(`select app.assign_invoice_number($1, 'credit_note'::public.invoice_kind)`, [
            organizationId,
          ]),
        /cannot issue a document for this agency/i,
      )
    })

    expect(await counters()).toEqual(before)
  })

  it('refuses a session that has not passed its second factor', async () => {
    const before = await counters()

    await db.asUser(
      ownerId,
      async (s) => {
        await s.expectRejection(
          () =>
            s.sql(`select app.assign_invoice_number($1, 'invoice'::public.invoice_kind)`, [
              organizationId,
            ]),
          /cannot issue a document for this agency/i,
        )
      },
      { aal: 'aal1' },
    )

    expect(await counters()).toEqual(before)
  })

  it('refuses a restricted agency, which may not write its own records', async () => {
    const before = await counters()
    await db.exec(`select app.billing_writing(); delete from public.billing_subscriptions;`)
    try {
      await db.asUser(ownerId, async (s) => {
        await s.expectRejection(
          () =>
            s.sql(`select app.assign_invoice_number($1, 'invoice'::public.invoice_kind)`, [
              organizationId,
            ]),
          /cannot issue a document for this agency/i,
        )
      })
    } finally {
      // Both agencies: the delete above is indiscriminate, and the other
      // agency's own numbering is asserted further down.
      await subscribe(organizationId)
      await subscribe(otherOrganizationId)
    }
    expect(await counters()).toEqual(before)
  })

  it('refuses an unauthenticated caller at the grant, not at the check', async () => {
    await db.asAnon(async (s) => {
      await s.expectRejection(
        () =>
          s.sql(`select app.assign_invoice_number($1, 'invoice'::public.invoice_kind)`, [
            organizationId,
          ]),
        /permission denied|does not exist|schema/i,
      )
    })
  })

  it('leaves the privileges and the definer property exactly as they were', async () => {
    const [row] = await db.sql<{
      secdef: boolean
      volatility: string
      owner: string
      authenticated: boolean
      anon: boolean
    }>(
      `select p.prosecdef as secdef,
              p.provolatile as volatility,
              pg_get_userbyid(p.proowner) as owner,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
              has_function_privilege('anon', p.oid, 'EXECUTE') as anon
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app' and p.proname = 'assign_invoice_number'`,
    )
    expect(row!.secdef).toBe(true)
    expect(row!.volatility).toBe('v')
    expect(row!.authenticated).toBe(true)
    expect(row!.anon).toBe(false)
  })
})

describe('document issuance through the product', () => {
  it('issues an invoice for a signed-in staff member and advances one counter', async () => {
    const before = await counters()
    const rentalId = await makeRental()
    const number = await issueAsStaff(rentalId)

    expect(number).toBe(`INV-${String(before.invoice_number_next).padStart(5, '0')}`)
    const after = await counters()
    expect(after.invoice_number_next).toBe(before.invoice_number_next + 1)
    expect(after.credit_note_next).toBe(before.credit_note_next)
  })

  it('issues a credit note for a manager from the separate credit-note series', async () => {
    const rentalId = await makeRental()
    await issueAsStaff(rentalId)
    const [invoice] = await db.sql<{ id: string }>(
      `select id from public.rental_invoices
        where rental_id = $1 and kind = 'invoice' and status = 'issued'`,
      [rentalId],
    )

    const before = await counters()
    const [note] = await db.asUser(managerId, (s) =>
      s.sql<{ document_number: string }>(
        `select document_number from public.rental_credit_note_issue($1, 'Goodwill', null, null)`,
        [invoice!.id],
      ),
    )

    expect(note!.document_number).toBe(`CRN-${String(before.credit_note_next).padStart(5, '0')}`)
    const after = await counters()
    expect(after.credit_note_next).toBe(before.credit_note_next + 1)
    expect(after.invoice_number_next).toBe(before.invoice_number_next)
  })

  it('allocates a credit through rental_credit_allocate', async () => {
    const rentalId = await makeRental()
    await issueAsStaff(rentalId)
    const [invoice] = await db.sql<{ id: string }>(
      `select id from public.rental_invoices
        where rental_id = $1 and kind = 'invoice' and status = 'issued'`,
      [rentalId],
    )

    const before = await counters()
    const [result] = await db.asUser(managerId, (s) =>
      s.sql<{ result: { document_number: string } }>(
        `select public.rental_credit_allocate($1, null, 0, 'Allocated correction', gen_random_uuid()) as result`,
        [invoice!.id],
      ),
    )

    expect(result!.result.document_number).toBe(
      `CRN-${String(before.credit_note_next).padStart(5, '0')}`,
    )
    expect((await counters()).credit_note_next).toBe(before.credit_note_next + 1)
  })

  it('replaces an invoice through the reissue quote path, which is SECURITY DEFINER', async () => {
    /*
     * rental_invoice_reissue_confirm is a definer function that reaches the
     * numbering helper through two invoker functions. It is the one internal
     * path where the caller's own privileges are not what the nested call is
     * checked against, so it is the path most likely to be broken by a check
     * written in the wrong place.
     */
    const rentalId = await makeRental()
    const first = await issueAsStaff(rentalId)
    await addCharge(rentalId, 4_000)

    const before = await counters()
    const replacement = await db.asUser(managerId, async (s) => {
      const [preview] = await s.sql<{ preview: { quote_id: string } }>(
        `select public.rental_invoice_reissue_preview($1) as preview`,
        [rentalId],
      )
      const [row] = await s.sql<{ document_number: string }>(
        `select document_number
           from public.rental_invoice_reissue_confirm($1, $2, null::uuid, $3::uuid)`,
        [rentalId, 'Charges changed after issue', preview!.preview.quote_id],
      )
      return row!.document_number
    })

    expect(replacement).toBe(`INV-${String(before.invoice_number_next).padStart(5, '0')}`)
    expect(replacement).not.toBe(first)

    // One invoice number and one credit-note number, exactly as before.
    const after = await counters()
    expect(after.invoice_number_next).toBe(before.invoice_number_next + 1)
    expect(after.credit_note_next).toBe(before.credit_note_next + 1)

    // The superseded document is still there, still carrying its own number.
    const [superseded] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices
        where rental_id = $1 and document_number = $2`,
      [rentalId, first],
    )
    expect(superseded!.n).toBe(1)
  })

  it('still refuses a member of another agency who names the rental directly', async () => {
    const before = await counters()
    const rentalId = await makeRental()

    await db.asUser(otherOwnerId, async (s) => {
      await s.expectRejection(() =>
        s.sql(`select id from public.rental_invoice_issue($1, null)`, [rentalId]),
      )
    })

    expect(await counters()).toEqual(before)
  })
})

describe('the numbering invariants', () => {
  it('numbers consecutively, leaving no gap in the invoice sequence', async () => {
    const start = (await counters()).invoice_number_next
    const issued: string[] = []
    for (let i = 0; i < 3; i += 1) {
      issued.push(await issueAsStaff(await makeRental()))
    }

    expect(issued).toEqual([
      `INV-${String(start).padStart(5, '0')}`,
      `INV-${String(start + 1).padStart(5, '0')}`,
      `INV-${String(start + 2).padStart(5, '0')}`,
    ])
    expect(new Set(issued).size).toBe(3)
  })

  it('keeps the counter exactly one above the highest number issued', async () => {
    await issueAsStaff(await makeRental())

    const [highest] = await db.sql<{ top: number }>(
      `select max(substring(document_number from 'INV-([0-9]+)$')::int) as top
         from public.rental_invoices
        where organization_id = $1 and kind = 'invoice' and document_number is not null`,
      [organizationId],
    )
    expect((await counters()).invoice_number_next).toBe(highest!.top + 1)
  })

  it('numbers each agency from its own counter', async () => {
    const mine = await counters()
    const theirs = await counters(otherOrganizationId)

    const [row] = await db.asUser(otherOwnerId, (s) =>
      s.sql<{ number: string }>(
        `select app.assign_invoice_number($1, 'invoice'::public.invoice_kind) as number`,
        [otherOrganizationId],
      ),
    )
    expect(row!.number).toBe(`INV-${String(theirs.invoice_number_next).padStart(5, '0')}`)

    expect(await counters()).toEqual(mine)
    expect((await counters(otherOrganizationId)).invoice_number_next).toBe(
      theirs.invoice_number_next + 1,
    )
  })

  it('takes no number for a draft', async () => {
    const before = await counters()
    const rentalId = await makeRental()

    const [draft] = await db.asUser(staffId, (s) =>
      s.sql<{ document_number: string | null; status: string }>(
        `select document_number, status from public.rental_invoice_draft($1)`,
        [rentalId],
      ),
    )
    expect(draft!.status).toBe('draft')
    expect(draft!.document_number).toBeNull()
    expect(await counters()).toEqual(before)
  })

  it('burns no second number on an idempotent retry', async () => {
    const rentalId = await makeRental()
    const key = '3f6b1c2e-9a44-4d6f-8c21-0b7a5e2d9f10'
    const first = await issueAsStaff(rentalId, key)

    const before = await counters()
    const second = await issueAsStaff(rentalId, key)

    expect(second).toBe(first)
    expect(await counters()).toEqual(before)
  })

  it('keeps a voided number spoken for', async () => {
    const rentalId = await makeRental()
    const number = await issueAsStaff(rentalId)
    const [invoice] = await db.sql<{ id: string }>(
      `select id from public.rental_invoices
        where rental_id = $1 and kind = 'invoice' and status = 'issued'`,
      [rentalId],
    )

    const before = await counters()
    await db.asUser(managerId, (s) =>
      s.sql(`select id from public.rental_invoice_void($1, 'Raised in error')`, [invoice!.id]),
    )

    const [voided] = await db.sql<{ document_number: string; status: string }>(
      `select document_number, status from public.rental_invoices where id = $1`,
      [invoice!.id],
    )
    expect(voided!.status).toBe('void')
    expect(voided!.document_number).toBe(number)
    expect(await counters()).toEqual(before)
  })
})

describe('transactional behaviour', () => {
  it('rolls the counter back with the transaction that consumed it', async () => {
    const before = await counters()
    const rentalId = await makeRental()

    await db.exec('begin;')
    try {
      const inside = await db.asUser(staffId, (s) =>
        s.sql<{ document_number: string }>(
          `select document_number from public.rental_invoice_issue($1, null)`,
          [rentalId],
        ),
      )
      expect(inside[0]!.document_number).toBe(
        `INV-${String(before.invoice_number_next).padStart(5, '0')}`,
      )
    } finally {
      await db.exec('rollback;')
    }

    expect(await counters()).toEqual(before)
    const [documents] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_invoices where rental_id = $1`,
      [rentalId],
    )
    expect(documents!.n).toBe(0)
  })

  it('rolls a refusal back without leaving the counter moved', async () => {
    const before = await counters()

    /*
     * Hand-rolled rather than through `asUser`, because a refusal aborts the
     * open transaction and nothing -- not even `reset role` -- runs after it
     * until the block ends. The savepoint is what a PostgREST request has
     * implicitly: the statement fails, and the counter is as it was.
     */
    await db.exec('begin;')
    try {
      await db.exec(
        `set request.jwt.claim.sub = '${otherOwnerId}';` +
          ` set request.jwt.claims = '{"aal":"aal2"}';` +
          ` set role authenticated; savepoint before_refusal;`,
      )
      await db.expectRejection(
        () =>
          db.sql(`select app.assign_invoice_number($1, 'invoice'::public.invoice_kind)`, [
            organizationId,
          ]),
        /cannot issue a document for this agency/i,
      )
      await db.exec(`rollback to savepoint before_refusal; reset role;`)
    } finally {
      await db.exec('rollback; reset request.jwt.claim.sub; reset request.jwt.claims;')
    }

    expect(await counters()).toEqual(before)
  })

  it('serialises consecutive issues so no two documents share a number', async () => {
    /*
     * One connection, so this is sequence rather than contention: the real
     * two-session race is in concurrency/invoice-numbering.concurrency.test.ts.
     * What it does hold is that the `update ... returning` consumes the counter
     * once per document, which is the property the row lock exists to protect.
     */
    const before = await counters()
    const rentals = [await makeRental(), await makeRental(), await makeRental(), await makeRental()]
    const numbers: string[] = []
    for (const rentalId of rentals) {
      numbers.push(await issueAsStaff(rentalId))
    }

    expect(new Set(numbers).size).toBe(numbers.length)
    expect((await counters()).invoice_number_next).toBe(before.invoice_number_next + numbers.length)
  })
})
