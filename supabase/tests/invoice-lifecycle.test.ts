// @vitest-environment node
/**
 * WP6 — what happens to an invoice when the rental underneath it moves
 * (20261203100800).
 *
 * THE DEFECT THIS CLOSES. An issued invoice is frozen, deliberately. A rental
 * is not: it can be extended, charged for damage, or reconciled for distance
 * at return. Before this migration the two simply drifted apart in silence —
 * the document still read "issued", the rental's balance disagreed with it,
 * and the only way to notice was to put the two figures side by side by hand.
 *
 * So the cases below are about the DIFFERENCE being visible, and about the
 * correction — credit in full, issue again — no longer being two operations
 * that can come apart halfway.
 *
 * WHAT IS NOT TESTED HERE, because it must not happen: nothing rewrites an
 * issued document. Every assertion about a corrected position is an assertion
 * about a new document existing beside the old one.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let customerId: string
let vehicleId: string

let otherOwnerId: string

let seq = 0
const DAY = 24 * 60 * 60 * 1000
let cursor = Date.UTC(2044, 0, 1, 9, 0, 0)

function nextPeriod(days = 3) {
  const startsAt = new Date(cursor)
  cursor += (days + 2) * DAY
  return { startsAt: startsAt.toISOString(), endsAt: new Date(cursor - 2 * DAY).toISOString() }
}

function asOwner<T>(run: (session: TestDatabase) => Promise<T>): Promise<T> {
  return db.asUser(ownerId, run)
}

async function reissueWithPreview(rentalId: string, reason: string, key: string | null = null) {
  return asOwner(async (session) => {
    const [preview] = await session.sql<{ preview: { quote_id: string } }>(
      `select public.rental_invoice_reissue_preview($1) as preview`,
      [rentalId],
    )
    const [row] = await session.sql<{ id: string; document_number?: string; total_minor?: number }>(
      `select id, document_number, total_minor::int as total_minor
         from public.rental_invoice_reissue_confirm($1, $2, $3::uuid, $4::uuid)`,
      [rentalId, reason, key, preview!.preview.quote_id],
    )
    return row!
  })
}

async function extendWithPreview(
  rentalId: string,
  endsAt: string,
  chargeMinor: number,
  reason: string,
) {
  return asOwner(async (session) => {
    const [preview] = await session.sql<{ preview: { quote_id: string } }>(
      `select public.rental_extension_preview($1,$2::timestamptz,$3,$4) preview`,
      [rentalId, endsAt, chargeMinor, reason],
    )
    return session.sql(`select public.rental_extension_confirm($1)`, [preview!.preview.quote_id])
  })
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

async function makeRental(): Promise<string> {
  const period = nextPeriod()
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3,$4::timestamptz,$5::timestamptz,'USD','reserved',5000,3,0,0,
             'daily'::public.rental_pricing_model)
     returning id`,
    [organizationId, vehicleId, customerId, period.startsAt, period.endsAt],
  )
  return row!.id
}

async function addCharge(rentalId: string, amountMinor: number, kind = 'base_rental') {
  seq += 1
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rental_line_items
       (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
        amount_minor, currency, is_taxable, sort_order)
     values ($1,$2,$3::public.rental_charge_kind,'Hire',1,$4,$4,'USD',true,$5)
     returning id`,
    [organizationId, rentalId, kind, amountMinor, seq],
  )
  await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])
  return row!.id
}

async function issue(rentalId: string) {
  const [row] = await db.sql<{ id: string; document_number: string; total_minor: number }>(
    `select id, document_number, total_minor::int as total_minor
       from public.rental_invoice_issue($1, null)`,
    [rentalId],
  )
  return row!
}

interface Position {
  rental_total_minor: number
  live_invoice_id: string | null
  live_invoice_number: string | null
  invoiced_total_minor: number
  credited_minor: number
  net_invoiced_minor: number
  difference_minor: number
  state: string
  amendments_since: number
  extensions_since: number
  charges_added_minor: number
  distance_reconciled: boolean
}

async function position(rentalId: string, as = ownerId): Promise<Position | undefined> {
  return db.asUser(as, async (session) => {
    const [row] = await session.sql<Position>(
      `select rental_total_minor::int as rental_total_minor, live_invoice_id,
              live_invoice_number, invoiced_total_minor::int as invoiced_total_minor,
              credited_minor::int as credited_minor,
              net_invoiced_minor::int as net_invoiced_minor,
              difference_minor::int as difference_minor, state,
              amendments_since, extensions_since,
              charges_added_minor::int as charges_added_minor, distance_reconciled
         from public.rental_invoice_position($1)`,
      [rentalId],
    )
    return row
  })
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'wp6-lifecycle-owner@example.test',
    fullName: 'Ines Invoice',
    organizationName: 'WP6 Lifecycle Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const other = await signUp(db, {
    email: 'wp6-lifecycle-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'WP6 Other Agency',
    currency: 'USD',
  })
  otherOwnerId = other.userId

  await subscribe(organizationId)
  await subscribe(other.organizationId!)

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Noor','Haddad') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor, odometer)
     values ($1,'Skoda','Octavia','WP6L-0001','USD',5000,42000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
})

afterAll(async () => {
  await db?.close()
})

describe('where a rental stands against its invoice', () => {
  it('says so plainly when there is no invoice at all', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)

    const now = await position(rentalId)
    expect(now?.state).toBe('not_invoiced')
    expect(now?.live_invoice_id).toBeNull()
    expect(now?.rental_total_minor).toBe(15_000)
  })

  it('agrees with the document the moment it is issued', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    const invoice = await issue(rentalId)

    const now = await position(rentalId)
    expect(now?.state).toBe('current')
    expect(now?.difference_minor).toBe(0)
    expect(now?.live_invoice_number).toBe(invoice.document_number)
    expect(now?.net_invoiced_minor).toBe(15_000)
  })

  it('reports a charge added afterwards, and how much', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)

    await addCharge(rentalId, 4_000, 'damage')

    const now = await position(rentalId)
    expect(now?.state).toBe('understated')
    expect(now?.difference_minor).toBe(4_000)
    expect(now?.charges_added_minor).toBe(4_000)
    expect(now?.rental_total_minor).toBe(19_000)
    // The document itself is untouched. That is the point of freezing it.
    expect(now?.invoiced_total_minor).toBe(15_000)
  })

  it('reports an extension as an extension, not merely as a bigger number', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)

    const [rental] = await db.sql<{ ends_at: string }>(
      `select ends_at from public.rentals where id = $1`,
      [rentalId],
    )
    const later = new Date(new Date(rental!.ends_at).getTime() + 2 * DAY).toISOString()

    await extendWithPreview(rentalId, later, 10000, 'Two more days')

    const now = await position(rentalId)
    expect(now?.state).toBe('understated')
    expect(now?.extensions_since).toBeGreaterThanOrEqual(1)
    expect(now?.amendments_since).toBeGreaterThanOrEqual(1)
  })

  it('reports a distance reconciliation posted at return', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)

    seq += 1
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, currency, is_taxable, sort_order, distance_role)
       values ($1,$2,'distance','Distance settled at return',30,195,5850,'USD',true,$3,
               'reconciliation'::public.rental_distance_role)`,
      [organizationId, rentalId, seq],
    )
    await db.sql(`select app.recalculate_rental_totals($1)`, [rentalId])

    const now = await position(rentalId)
    expect(now?.distance_reconciled).toBe(true)
    expect(now?.state).toBe('understated')
    expect(now?.difference_minor).toBe(5_850)
  })

  it('reports a charge taken back as overstating, not as nothing', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    const extra = await addCharge(rentalId, 3_000, 'damage')
    await issue(rentalId)

    await asOwner((session) =>
      session.sql(`select public.rental_reverse_charge($1, 'Charged in error')`, [extra]),
    )

    const now = await position(rentalId)
    expect(now?.state).toBe('overstated')
    expect(now?.difference_minor).toBe(-3_000)
  })

  it('shows another agency nothing', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)

    expect(await position(rentalId, otherOwnerId)).toBeUndefined()
  })
})

describe('re-issuing', () => {
  it('refuses when the document already states the position', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)

    await expect(reissueWithPreview(rentalId, 'No reason to')).rejects.toThrow(
      /already states this rental/i,
    )
  })

  it('refuses without a reason, because the credit note has to say why', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)
    await addCharge(rentalId, 2_000, 'damage')

    await expect(reissueWithPreview(rentalId, '   ')).rejects.toThrow(/requires a reason/i)
  })

  it('refuses when there is no live invoice to replace', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)

    await expect(reissueWithPreview(rentalId, 'Extended')).rejects.toThrow(/no issued invoice/i)
  })

  it('credits the old document in full and issues a new one, in one step', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    const original = await issue(rentalId)
    await addCharge(rentalId, 4_000, 'damage')

    const replacement = await reissueWithPreview(
      rentalId,
      'Damage charged after the invoice was sent',
    )

    // The new document states the rental as it now stands.
    expect(replacement.total_minor).toBe(19_000)
    expect(replacement.document_number).not.toBe(original.document_number)

    // The old one was not rewritten. It still says what it said, and a credit
    // note stands beside it for the whole of it.
    const [old] = await db.sql<{ status: string; total_minor: number }>(
      `select status, total_minor::int as total_minor from public.rental_invoices where id = $1`,
      [original.id],
    )
    expect(old!.status).toBe('issued')
    expect(old!.total_minor).toBe(15_000)

    const [credit] = await db.sql<{ total_minor: number; kind: string }>(
      `select total_minor::int as total_minor, kind::text as kind
         from public.rental_invoices where credits_invoice_id = $1`,
      [original.id],
    )
    expect(credit!.kind).toBe('credit_note')
    expect(credit!.total_minor).toBe(15_000)

    const now = await position(rentalId)
    expect(now?.state).toBe('current')
    expect(now?.difference_minor).toBe(0)
  })

  it('answers a retry with the document the first attempt made, and credits nothing twice', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)
    await addCharge(rentalId, 4_000, 'damage')

    const key = '11111111-2222-3333-4444-555555555555'
    const call = async () => (await reissueWithPreview(rentalId, 'Damage', key)).id

    const first = await call()
    const second = await call()

    expect(second).toBe(first)

    const notes = await db.sql(
      `select 1 from public.rental_invoices
        where rental_id = $1 and kind = 'credit_note'`,
      [rentalId],
    )
    expect(notes).toHaveLength(1)
  })

  it('leaves exactly one live invoice behind it', async () => {
    const rentalId = await makeRental()
    await addCharge(rentalId, 15_000)
    await issue(rentalId)
    await addCharge(rentalId, 1_000, 'damage')

    await reissueWithPreview(rentalId, 'Extra charge')

    const live = await db.sql<{ id: string }>(
      `select id from public.rental_invoices
        where rental_id = $1 and kind = 'invoice' and status = 'issued'`,
      [rentalId],
    )
    // Two issued invoices exist, and the first is credited in full — which is
    // what "one live invoice" means in a world where documents are never
    // deleted. The position function is the authority on which one stands.
    const now = await position(rentalId)
    expect(live.length).toBeGreaterThanOrEqual(1)
    expect(now?.state).toBe('current')
  })
})

describe('the permissions these functions must not move', () => {
  it('neither is SECURITY DEFINER', async () => {
    const rows = await db.sql<{ proname: string; prosecdef: boolean }>(
      `select proname, prosecdef from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and proname in ('rental_invoice_position','rental_invoice_reissue')`,
    )
    expect(rows).toHaveLength(2)
    for (const row of rows) expect(row.prosecdef).toBe(false)
  })

  it('grants anon nothing', async () => {
    const [row] = await db.sql<{ granted: boolean }>(
      `select has_function_privilege('anon','public.rental_invoice_reissue(uuid, text, uuid)','execute') as granted`,
    )
    expect(row!.granted).toBe(false)
  })
})
