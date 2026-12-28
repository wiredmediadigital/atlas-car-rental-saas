// @vitest-environment node
/**
 * The return review: what the desk reads when it closes a rental, and the one
 * thing that must not happen while it is open.
 *
 * TWO INVARIANTS. First, completing a rental cannot throw away a proposal
 * nobody decided — a completed rental takes no further charges, so an
 * undecided proposal on one is money that can never be collected and never be
 * written off, and nobody can tell afterwards which it was. Second, the
 * figures the desk reads are the figures that will be posted: the tax on an
 * undecided proposal is projected with the same arithmetic the posting path
 * uses, and the tax on a confirmed one is read from the snapshots of the line
 * it actually became.
 *
 * `rental_charge_review` is a read. Everything asserted here about what it
 * returns is asserted again against the ledger, because a screen agreeing
 * with itself proves nothing.
 *
 * Types, again: this harness returns `bigint` as a JavaScript number and
 * `numeric` as a string.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let organizationId: string
let vatId: string

let seed = 0

/** 20% VAT, in parts per million, as the tax engine stores a rate. */
const VAT_PPM = 200_000

type ReviewRow = {
  entry_kind: string
  proposal_id: string | null
  line_item_id: string | null
  source: string
  kind: string
  status: string
  description: string
  amount_minor: number
  tax_minor: number
  total_minor: number
  taxes: { display_name: string; rate_ppm: number; tax_minor: number }[]
  basis: Record<string, unknown>
  decided_by_name: string | null
  decision_reason: string | null
  is_adjusted: boolean
  is_automatic: boolean
}

const review = async (rentalId: string) =>
  db.asUser(ownerId, (session) =>
    session.sql<ReviewRow>(`select * from public.rental_charge_review($1)`, [rentalId]),
  )

/**
 * A rental that ends `endsInDays` from now, taxed at the agency's VAT, with a
 * fuel and late-return policy already configured.
 */
async function createRental(options: { endsAt?: string; taxed?: boolean } = {}) {
  seed += 1
  const ends = options.endsAt ?? 'now()'
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model, included_distance, distance_rate_minor)
     values ($1,'Skoda','Octavia',$2,'EUR',0,5000,'daily_included',100,50) returning id`,
    [organizationId, `REV-${seed}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Review',$2) returning id`,
    [organizationId, `Case ${seed}`],
  )
  const [rental] = await db.sql<{ id: string; starts_at: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
       pricing_model, included_distance, distance_rate_minor, tax_contract_v2, tax_default_ids)
     values ($1,$2,$3, (${ends})::timestamptz - interval '3 days', (${ends})::timestamptz,
       'EUR','reserved',5000,3,0,0,'daily_included',300,50, true,
       ${options.taxed === false ? `'{}'::uuid[]` : `array[$4::uuid]`})
     returning id, starts_at::text`,
    options.taxed === false
      ? [organizationId, vehicle!.id, customer!.id]
      : [organizationId, vehicle!.id, customer!.id, vatId],
  )
  return { id: rental!.id, startsAt: rental!.starts_at }
}

async function runRental(
  rental: { id: string; startsAt: string },
  opts: { returnFuel?: number; returnOdometer?: number; returnedAt?: string } = {},
) {
  await db.sql(`select public.rental_check_out($1, 1000, 100::smallint, null, $2::timestamptz)`, [
    rental.id,
    rental.startsAt,
  ])
  await db.sql(
    `select public.rental_check_in($1, $2, $3::smallint, null, (${opts.returnedAt ?? 'now()'})::timestamptz)`,
    [rental.id, opts.returnOdometer ?? 1100, opts.returnFuel ?? 100],
  )
}

const proposalIdFor = async (rentalId: string, source: string) => {
  const [row] = await db.sql<{ id: string }>(
    `select id from public.rental_proposed_charges where rental_id = $1 and source = $2`,
    [rentalId, source],
  )
  return row!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@review.test',
    fullName: 'Review Owner',
    organizationName: 'Review Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const staff = await signUp(db, { email: 'staff@review.test', fullName: 'Review Staff' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const [vat] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1,'vat','VAT',${VAT_PPM},'VAT-REV') as id`,
      [organizationId],
    ),
  )
  vatId = vat!.id

  // Fuel at 50 minor units a percentage point, late returns at 1000 an hour.
  await db.sql(
    `update public.organization_settings set
       fuel_charge_method = 'per_percentage_point', fuel_return_rule = 'full_to_full',
       fuel_tolerance_percent = 0, fuel_charge_per_percent_minor = 50,
       fuel_service_fee_minor = 0, fuel_charge_taxable = true,
       late_return_charge_method = 'hourly', late_return_grace_minutes = 0,
       late_return_hourly_minor = 1000, late_return_charge_taxable = true,
       damage_charge_method = 'assessed', damage_requires_evidence = false
     where organization_id = $1`,
    [organizationId],
  )
}, 600_000)

afterAll(async () => db?.close())

describe('completing a rental does not discard an undecided proposal', () => {
  it('refuses while one is still proposed, and names how many', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })

    const pending = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_proposed_charges
        where rental_id = $1 and status = 'proposed'`,
      [rental.id],
    )
    expect(pending[0]!.n).toBeGreaterThan(0)

    const message = await db.expectRejection(
      () => db.asUser(ownerId, (s) => s.sql(`select public.rental_complete($1)`, [rental.id])),
      /still undecided/i,
    )
    expect(message).toMatch(/1 charge/)

    const [after] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rental.id],
    )
    expect(after!.status).toBe('active')
  })

  it('lets it through once every proposal is decided, either way', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })

    const fuelId = await proposalIdFor(rental.id, 'fuel_shortfall')
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_proposed_charge_waive($1, 'Goodwill, long-standing customer')`, [
        fuelId,
      ]),
    )
    await db.asUser(ownerId, (s) => s.sql(`select public.rental_complete($1)`, [rental.id]))

    const [after] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rental.id],
    )
    expect(after!.status).toBe('completed')
  })

  it('never stands in the way of recording the vehicle back', async () => {
    // The physical return and the financial close are different events, and
    // the first has never waited for the second.
    const rental = await createRental()
    await runRental(rental, { returnFuel: 10 })

    const [row] = await db.sql<{ returned_at: string | null }>(
      `select returned_at::text from public.rentals where id = $1`,
      [rental.id],
    )
    expect(row!.returned_at).not.toBeNull()
  })

  it('does not interfere with a rental that has no proposals at all', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 100 })
    expect(
      await db.sql(`select 1 from public.rental_proposed_charges where rental_id = $1`, [
        rental.id,
      ]),
    ).toHaveLength(0)

    await db.asUser(ownerId, (s) => s.sql(`select public.rental_complete($1)`, [rental.id]))
    const [after] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rental.id],
    )
    expect(after!.status).toBe('completed')
  })

  it('refuses a direct status write as well, not only the function', async () => {
    // The guard is a trigger precisely so that it is not a property of one
    // button. Anything that moves a rental to completed meets it.
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })

    await db.expectRejection(
      () => db.sql(`update public.rentals set status = 'completed' where id = $1`, [rental.id]),
      /still undecided/i,
    )
  })
})

describe('what the review shows', () => {
  it('prices an undecided proposal with the taxes the rental already carries', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })

    const rows = await review(rental.id)
    const fuel = rows.find((r) => r.source === 'fuel_shortfall')!

    // 40 points short at 50 each.
    expect(fuel.amount_minor).toBe(2000)
    expect(fuel.status).toBe('proposed')
    expect(fuel.tax_minor).toBe(400)
    expect(fuel.total_minor).toBe(2400)
    expect(fuel.taxes).toEqual([{ display_name: 'VAT', rate_ppm: VAT_PPM, tax_minor: 400 }])
    expect(fuel.is_automatic).toBe(false)
    expect(fuel.is_adjusted).toBe(false)
    expect(fuel.decided_by_name).toBeNull()

    // The operational facts, so the desk can see why the number is the number.
    expect(fuel.basis).toMatchObject({
      expected_percent: 100,
      return_percent: 60,
      chargeable_percent: 40,
      per_percent_minor: 50,
    })

    // And none of it is money yet.
    const lines = await db.sql(
      `select 1 from public.rental_line_items where rental_id = $1 and kind = 'fuel'`,
      [rental.id],
    )
    expect(lines).toHaveLength(0)
  })

  it('shows no tax at all on a proposal the rental is not taxed on', async () => {
    const rental = await createRental({ taxed: false })
    await runRental(rental, { returnFuel: 60 })

    const fuel = (await review(rental.id)).find((r) => r.source === 'fuel_shortfall')!
    expect(fuel.tax_minor).toBe(0)
    expect(fuel.taxes).toEqual([])
    expect(fuel.total_minor).toBe(fuel.amount_minor)
  })

  it('reads a confirmed proposal’s tax from the line it actually became', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })
    const proposalId = await proposalIdFor(rental.id, 'fuel_shortfall')

    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [proposalId]),
    )

    const fuel = (await review(rental.id)).find((r) => r.source === 'fuel_shortfall')!
    expect(fuel.status).toBe('confirmed')
    expect(fuel.line_item_id).not.toBeNull()
    expect(fuel.amount_minor).toBe(2000)
    expect(fuel.tax_minor).toBe(400)
    expect(fuel.decided_by_name).toBe('Review Owner')

    // Against the ledger, not against itself.
    const [snapshot] = await db.sql<{ tax_minor: number }>(
      `select sum(tax_minor)::bigint as tax_minor from public.rental_line_item_tax_snapshots
        where rental_line_item_id = $1`,
      [fuel.line_item_id],
    )
    expect(Number(snapshot!.tax_minor)).toBe(400)
  })

  it('marks an adjusted charge as adjusted, and keeps the reason', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })
    const proposalId = await proposalIdFor(rental.id, 'fuel_shortfall')

    await db.asUser(staffId, (s) =>
      s.sql(
        `select public.rental_proposed_charge_confirm($1, 1500, 'Gauge disputed at the desk', null)`,
        [proposalId],
      ),
    )

    const fuel = (await review(rental.id)).find((r) => r.source === 'fuel_shortfall')!
    expect(fuel.is_adjusted).toBe(true)
    expect(fuel.amount_minor).toBe(1500)
    expect(fuel.tax_minor).toBe(300)
    expect(fuel.decision_reason).toBe('Gauge disputed at the desk')
    expect(fuel.decided_by_name).toBe('Review Staff')
  })

  it('keeps a waived charge visible, at no money, with who waived it and why', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })

    const waiveId = await proposalIdFor(rental.id, 'fuel_shortfall')
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_proposed_charge_waive($1, 'Returned to the wrong pump')`, [
        waiveId,
      ]),
    )

    const fuel = (await review(rental.id)).find((r) => r.source === 'fuel_shortfall')!
    expect(fuel.status).toBe('waived')
    expect(fuel.tax_minor).toBe(0)
    expect(fuel.decision_reason).toBe('Returned to the wrong pump')
    expect(fuel.decided_by_name).toBe('Review Owner')
    expect(fuel.line_item_id).toBeNull()
  })

  it('shows the distance charge the engine posted by itself, and offers no decision on it', async () => {
    const rental = await createRental()
    // 900 allowed across three days, 2000 driven: the engine posts the excess.
    await runRental(rental, { returnOdometer: 3000, returnFuel: 100 })

    const rows = await review(rental.id)
    const distance = rows.filter((r) => r.source === 'distance')
    expect(distance.length).toBeGreaterThan(0)
    for (const row of distance) {
      expect(row.is_automatic).toBe(true)
      expect(row.status).toBe('posted')
      expect(row.proposal_id).toBeNull()
      expect(row.line_item_id).not.toBeNull()
      // Already on the contract, tax and all: the review shows it, and offers
      // nothing that would charge it a second time.
      expect(row.tax_minor).toBe(Math.round(row.amount_minor * 0.2))
      expect(row.total_minor).toBe(row.amount_minor + row.tax_minor)
    }

    // It really is on the contract already.
    const posted = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_line_items
        where rental_id = $1 and kind = 'distance'`,
      [rental.id],
    )
    expect(posted[0]!.n).toBe(distance.length)
  })

  it('does not show a confirmed proposal twice, as a proposal and as a posting', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })
    const proposalId = await proposalIdFor(rental.id, 'fuel_shortfall')
    await db.asUser(ownerId, (s) =>
      s.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [proposalId]),
    )

    const rows = await review(rental.id)
    const fuelRows = rows.filter((r) => r.kind === 'fuel')
    expect(fuelRows).toHaveLength(1)
    expect(fuelRows[0]!.entry_kind).toBe('proposal')
  })

  it('shows an older rental’s distance tax at the rate that rental was frozen at', async () => {
    // A rental from before charge-level tax carries no components on its
    // lines; its tax is the rate on the rental, and that is what the ledger
    // charges for it. A review showing nothing would understate the bill.
    seed += 1
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model, included_distance, distance_rate_minor)
       values ($1,'Skoda','Octavia',$2,'EUR',0,5000,'daily_included',100,50) returning id`,
      [organizationId, `LEG-${seed}`],
    )
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Legacy',$2) returning id`,
      [organizationId, `Case ${seed}`],
    )
    const [legacy] = await db.sql<{ id: string; starts_at: string }>(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, tax_label, deposit_minor,
         pricing_model, included_distance, distance_rate_minor)
       values ($1,$2,$3, now() - interval '3 days', now(),
         'EUR','reserved',5000,3,2000,'VAT',0,'daily_included',300,50)
       returning id, starts_at::text`,
      [organizationId, vehicle!.id, customer!.id],
    )
    await runRental({ id: legacy!.id, startsAt: legacy!.starts_at }, { returnOdometer: 3000 })

    const distance = (await review(legacy!.id)).filter((r) => r.source === 'distance')
    expect(distance.length).toBeGreaterThan(0)
    for (const row of distance) {
      expect(row.tax_minor).toBe(Math.round(row.amount_minor * 0.2))
      expect(row.taxes).toEqual([
        { display_name: 'VAT', rate_ppm: VAT_PPM, tax_minor: row.tax_minor },
      ])
    }

    // And that is the tax the ledger itself put on the rental.
    const [totals] = await db.sql<{ tax_minor: number }>(
      `select tax_minor from public.rentals where id = $1`,
      [legacy!.id],
    )
    const expected = distance.reduce((sum, row) => sum + row.tax_minor, 0)
    expect(Number(totals!.tax_minor)).toBeGreaterThanOrEqual(expected)
  })

  it('leaves the hire and the extras out of it', async () => {
    const rental = await createRental()
    await runRental(rental, { returnFuel: 60 })

    const rows = await review(rental.id)
    expect(rows.some((r) => r.kind === 'base_rental')).toBe(false)
  })

  it('refuses a rental in another agency', async () => {
    const other = await signUp(db, {
      email: 'owner@review-other.test',
      organizationName: 'Other Review Agency',
    })
    const rental = await createRental()

    await db.expectRejection(
      () =>
        db.asUser(other.userId, (s) =>
          s.sql(`select public.rental_charge_review($1)`, [rental.id]),
        ),
      /not found/i,
    )
  })

  it('is not callable by an unauthenticated client', async () => {
    const [row] = await db.sql<{ can: boolean }>(
      `select has_function_privilege('anon', 'public.rental_charge_review(uuid)', 'execute') as can`,
    )
    expect(row!.can).toBe(false)
  })
})
