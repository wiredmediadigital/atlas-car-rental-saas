// @vitest-environment node
/**
 * E-1 to E-4: structured fuel, mileage, late-return and damage policies, and
 * the proposal they produce rather than the charge they do not.
 *
 * THE INVARIANT THIS FILE EXISTS FOR. A policy is a promise about money. The
 * dangerous failure is not a wrong number on screen -- it is a number that
 * reaches `rental_line_items`, because that table is the contract, the invoice
 * and the customer's balance. So the assertions below are mostly about what
 * does NOT happen: no proposal from an agency that configured nothing, no
 * charge from a proposal nobody confirmed, no second charge from a proposal
 * confirmed twice, no damage charge from an incident alone, and no term
 * changing on a rental that was already agreed.
 *
 * The other half is arithmetic, and it is asserted against the measurements
 * rather than against itself: a fuel charge is checked against the two gauge
 * readings it came from, a late charge against the agreed and actual return
 * times, and the extension case against the clock the customer last agreed to.
 *
 * A NOTE ON TYPES, because it costs an hour every time somebody forgets. This
 * harness returns `bigint` as a JavaScript number and `numeric` as a string.
 * So every money column below is compared against a number and `quantity`
 * against a string, and that asymmetry is the driver's, not the schema's.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, extendWithAuthoritativeQuote, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let outsiderId: string

let seed = 0

type Proposal = {
  id: string
  source: string
  kind: string
  status: string
  description: string
  quantity: string
  unit_amount_minor: number
  proposed_amount_minor: number
  posted_amount_minor: number | null
  line_item_id: string | null
  decision_reason: string | null
  decided_by: string | null
  is_taxable: boolean
  basis: Record<string, unknown>
}

const POLICY_COLUMNS = [
  'fuel_charge_method',
  'fuel_return_rule',
  'fuel_tolerance_percent',
  'fuel_charge_per_percent_minor',
  'fuel_service_fee_minor',
  'late_return_charge_method',
  'late_return_grace_minutes',
  'late_return_hourly_minor',
  'late_return_daily_minor',
  'late_return_cap_minor',
  'damage_charge_method',
  'damage_excess_caps_liability',
  'damage_requires_evidence',
  // UAT P2: the agency mileage defaults were retired by 20270207100000.
] as const

/** Reset every structured policy to the state a new agency starts in. */
async function clearPolicy(orgId: string) {
  await db.sql(
    `update public.organization_settings set
       fuel_charge_method = 'not_configured', fuel_return_rule = 'full_to_full',
       fuel_tolerance_percent = 0, fuel_charge_per_percent_minor = 0,
       fuel_service_fee_minor = 0, fuel_charge_taxable = true,
       late_return_charge_method = 'not_configured', late_return_grace_minutes = 0,
       late_return_hourly_minor = 0, late_return_daily_minor = 0,
       late_return_cap_minor = null, late_return_charge_taxable = true,
       damage_charge_method = 'not_configured', damage_excess_caps_liability = true,
       damage_requires_evidence = true, damage_charge_taxable = true
     where organization_id = $1`,
    [orgId],
  )
}

async function setPolicy(orgId: string, assignments: string) {
  await db.sql(
    `update public.organization_settings set ${assignments} where organization_id = $1`,
    [orgId],
  )
}

/**
 * A reserved rental. `endsAt` is a SQL expression; the start is three days
 * before it, so a rental that ended a week ago is still a valid period.
 */
async function createRental(
  orgId: string,
  options: { endsAt?: string; pricingModel?: string; extra?: string } = {},
): Promise<{ id: string; startsAt: string }> {
  seed += 1
  const ends = options.endsAt ?? 'now()'
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Skoda','Octavia',$2,'EUR',0,5000,'daily') returning id`,
    [orgId, `POL-${seed}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Policy',$2) returning id`,
    [orgId, `Case ${seed}`],
  )
  const [rental] = await db.sql<{ id: string; starts_at: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model
       ${options.extra ? ', ' + options.extra.split('=')[0]!.trim() : ''})
     values ($1,$2,$3, (${ends})::timestamptz - interval '3 days', (${ends})::timestamptz,
       'EUR','reserved',5000,3,0,0,'${options.pricingModel ?? 'daily'}'
       ${options.extra ? ', ' + options.extra.split('=').slice(1).join('=').trim() : ''})
     returning id, starts_at::text`,
    [orgId, vehicle!.id, customer!.id],
  )
  return { id: rental!.id, startsAt: rental!.starts_at }
}

/** Takes a rental out at its agreed start and brings it back. */
async function runRental(
  rental: { id: string; startsAt: string },
  opts: {
    pickupFuel?: number | null
    returnFuel?: number | null
    pickupOdometer?: number
    returnOdometer?: number
    returnedAt?: string
  } = {},
) {
  await db.sql(`select public.rental_check_out($1, $2, $3, null, $4::timestamptz)`, [
    rental.id,
    opts.pickupOdometer ?? 1000,
    opts.pickupFuel === undefined ? 100 : opts.pickupFuel,
    rental.startsAt,
  ])
  await db.sql(
    `select public.rental_check_in($1, $2, $3, null, (${opts.returnedAt ?? 'now()'})::timestamptz)`,
    [rental.id, opts.returnOdometer ?? 1100, opts.returnFuel === undefined ? 100 : opts.returnFuel],
  )
}

const proposalsFor = async (rentalId: string) =>
  db.sql<Proposal>(
    `select * from public.rental_proposed_charges where rental_id = $1 order by source`,
    [rentalId],
  )

const lineItemsFor = async (rentalId: string) =>
  db.sql<{ kind: string; amount_minor: number; description: string }>(
    `select kind, amount_minor, description from public.rental_line_items
      where rental_id = $1 order by created_at`,
    [rentalId],
  )

const chargesOfKind = async (rentalId: string, kind: string) =>
  (await lineItemsFor(rentalId)).filter((l) => l.kind === kind)

/** An incident on a rental, with a storage path nobody else has used. */
async function reportIncident(rentalId: string, withEvidence: boolean) {
  seed += 1
  const [vehicle] = await db.sql<{ vehicle_id: string }>(
    `select vehicle_id from public.rentals where id = $1`,
    [rentalId],
  )
  const [incident] = await db.sql<{ id: string }>(
    `insert into public.incidents (organization_id, incident_type, vehicle_id, rental_id,
       description, reported_by, responsibility)
     values ($1,'vehicle_damage',$2,$3,$4,$5,'customer') returning id`,
    [organizationId, vehicle!.vehicle_id, rentalId, `Damage case ${seed}`, ownerId],
  )
  if (withEvidence) {
    await db.sql(
      `insert into public.incident_attachments (organization_id, incident_id, kind,
         storage_path, file_name, content_type, byte_size, uploaded_by)
       values ($1,$2,'photo',$3,'damage.jpg','image/jpeg',1234,$4)`,
      [organizationId, incident!.id, `incidents/${incident!.id}/${seed}.jpg`, ownerId],
    )
  }
  return incident!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@policy.test',
    fullName: 'Policy Owner',
    organizationName: 'Policy Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@policy.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'staff@policy.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@policy-other.test',
    organizationName: 'Other Policy Agency',
  })
  outsiderId = other.userId
}, 600_000)

afterAll(async () => db?.close())

describe('an agency that has configured nothing', () => {
  it('starts with every structured policy inert and every rate at zero', async () => {
    const [row] = await db.sql<Record<string, unknown>>(
      `select ${POLICY_COLUMNS.join(', ')} from public.organization_settings where organization_id = $1`,
      [organizationId],
    )
    expect(row).toEqual({
      fuel_charge_method: 'not_configured',
      fuel_return_rule: 'full_to_full',
      fuel_tolerance_percent: 0,
      fuel_charge_per_percent_minor: 0,
      fuel_service_fee_minor: 0,
      late_return_charge_method: 'not_configured',
      late_return_grace_minutes: 0,
      late_return_hourly_minor: 0,
      late_return_daily_minor: 0,
      late_return_cap_minor: null,
      damage_charge_method: 'not_configured',
      damage_excess_caps_liability: true,
      damage_requires_evidence: true,
    })
  })

  it('proposes nothing when a rental comes back empty and four days late', async () => {
    await clearPolicy(organizationId)
    const rental = await createRental(organizationId, {
      endsAt: `now() - interval '4 days'`,
    })
    await runRental(rental, { pickupFuel: 100, returnFuel: 0 })

    expect(await proposalsFor(rental.id)).toHaveLength(0)
    const lines = await lineItemsFor(rental.id)
    expect(lines.filter((l) => ['fuel', 'late_return', 'damage'].includes(l.kind))).toHaveLength(0)
  })

  it('still keeps its free-text clauses, which are the operative terms', async () => {
    await db.sql(
      `update public.organization_settings
          set fuel_policy = 'Return full. We charge per litre at pump price plus 15%.'
        where organization_id = $1`,
      [organizationId],
    )
    const [row] = await db.sql<{ fuel_policy: string }>(
      `select fuel_policy from public.organization_settings where organization_id = $1`,
      [organizationId],
    )
    expect(row!.fuel_policy).toMatch(/pump price/)
  })
})

describe('the snapshot taken when a rental is committed', () => {
  it('records the policy in force at creation, not the one in force at return', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_charge_per_percent_minor = 50`,
    )
    const rental = await createRental(organizationId)

    // The agency doubles its rate after the rental is agreed.
    await setPolicy(organizationId, `fuel_charge_per_percent_minor = 100`)
    await runRental(rental, { pickupFuel: 100, returnFuel: 80 })

    const [fuel] = await proposalsFor(rental.id)
    expect(fuel!.unit_amount_minor).toBe(50)
    expect(fuel!.proposed_amount_minor).toBe(1000)
  })

  it('refuses to let the agreed policy be rewritten afterwards', async () => {
    await clearPolicy(organizationId)
    const rental = await createRental(organizationId)
    await expect(
      db.sql(
        `update public.rentals set rental_policy_terms = '{"fuel":{"method":"per_percentage_point"}}'::jsonb
          where id = $1`,
        [rental.id],
      ),
    ).rejects.toThrow(/cannot be changed/i)
  })

  it('discards a policy the caller tried to state for itself', async () => {
    await clearPolicy(organizationId)
    seed += 1
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model)
       values ($1,'Seat','Leon',$2,'EUR',0,5000,'daily') returning id`,
      [organizationId, `POL-SELF-${seed}`],
    )
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Self','Stated') returning id`,
      [organizationId],
    )
    const [rental] = await db.sql<{ rental_policy_terms: { fuel: Record<string, unknown> } }>(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
         pricing_model, rental_policy_terms)
       values ($1,$2,$3, now(), now() + interval '1 day','EUR','reserved',5000,1,0,0,'daily',
         '{"fuel":{"method":"per_percentage_point","per_percent_minor":999999}}'::jsonb)
       returning rental_policy_terms`,
      [organizationId, vehicle!.id, customer!.id],
    )
    expect(rental!.rental_policy_terms.fuel.method).toBe('not_configured')
    expect(rental!.rental_policy_terms.fuel.per_percent_minor).toBe(0)
  })

  it('leaves rentals created before this release without a snapshot, and inert', async () => {
    // A rental whose snapshot is null is one agreed before structured policies
    // existed. Reproduced by suspending the trigger that writes it, which is
    // the only honest way to get a row in that state: the guard refuses to let
    // one be made afterwards, and that refusal is itself asserted above.
    await clearPolicy(organizationId)
    await db.sql(`alter table public.rentals disable trigger rentals_set_policy_terms`)
    let rental: { id: string; startsAt: string }
    try {
      rental = await createRental(organizationId)
    } finally {
      await db.sql(`alter table public.rentals enable trigger rentals_set_policy_terms`)
    }

    const [row] = await db.sql<{ rental_policy_terms: unknown }>(
      `select rental_policy_terms from public.rentals where id = $1`,
      [rental.id],
    )
    expect(row!.rental_policy_terms).toBeNull()

    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_charge_per_percent_minor = 500`,
    )
    await runRental(rental, { pickupFuel: 100, returnFuel: 10 })
    expect(await proposalsFor(rental.id)).toHaveLength(0)
  })
})

describe('fuel', () => {
  it('charges the shortfall below full, per percentage point, when the rule is full to full', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_return_rule = 'full_to_full',
       fuel_charge_per_percent_minor = 120, fuel_tolerance_percent = 0, fuel_service_fee_minor = 0`,
    )
    const rental = await createRental(organizationId)
    await runRental(rental, { pickupFuel: 100, returnFuel: 65 })

    const [fuel] = await proposalsFor(rental.id)
    expect(fuel!.source).toBe('fuel_shortfall')
    expect(fuel!.kind).toBe('fuel')
    expect(fuel!.status).toBe('proposed')
    expect(fuel!.quantity).toBe('35')
    expect(fuel!.proposed_amount_minor).toBe(4200)
    expect(fuel!.basis.expected_percent).toBe(100)
    expect(fuel!.basis.return_percent).toBe(65)
  })

  it('measures against the pickup level when the rule is same as pickup', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_return_rule = 'same_as_pickup',
       fuel_charge_per_percent_minor = 100`,
    )
    const rental = await createRental(organizationId)
    // Out at 50, back at 40: ten points short of where it started, not sixty
    // points short of full.
    await runRental(rental, { pickupFuel: 50, returnFuel: 40 })

    const [fuel] = await proposalsFor(rental.id)
    expect(fuel!.quantity).toBe('10')
    expect(fuel!.proposed_amount_minor).toBe(1000)
    expect(fuel!.basis.expected_percent).toBe(50)
  })

  it('ignores a shortfall inside the tolerance, because a gauge is not an instrument', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_return_rule = 'full_to_full',
       fuel_tolerance_percent = 10, fuel_charge_per_percent_minor = 100`,
    )
    const inside = await createRental(organizationId)
    await runRental(inside, { pickupFuel: 100, returnFuel: 92 })
    expect(await proposalsFor(inside.id)).toHaveLength(0)

    const outside = await createRental(organizationId)
    await runRental(outside, { pickupFuel: 100, returnFuel: 85 })
    const [fuel] = await proposalsFor(outside.id)
    // Fifteen points short, ten forgiven, five charged.
    expect(fuel!.quantity).toBe('5')
  })

  it('proposes nothing at all when a gauge reading is missing', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_charge_per_percent_minor = 100`,
    )
    const rental = await createRental(organizationId)
    await runRental(rental, { pickupFuel: 100, returnFuel: null })
    expect(await proposalsFor(rental.id)).toHaveLength(0)
  })

  it('proposes nothing when the rate is a configured zero', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_charge_per_percent_minor = 0,
       fuel_service_fee_minor = 0`,
    )
    const rental = await createRental(organizationId)
    await runRental(rental, { pickupFuel: 100, returnFuel: 0 })
    expect(await proposalsFor(rental.id)).toHaveLength(0)
  })

  it('adds the refuelling service fee only when there is a shortfall to service', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_charge_per_percent_minor = 100,
       fuel_service_fee_minor = 2500, fuel_tolerance_percent = 0`,
    )
    const short = await createRental(organizationId)
    await runRental(short, { pickupFuel: 100, returnFuel: 90 })
    const proposals = await proposalsFor(short.id)
    expect(proposals.map((p) => p.source).sort()).toEqual(['fuel_service_fee', 'fuel_shortfall'])
    expect(proposals.find((p) => p.source === 'fuel_service_fee')!.proposed_amount_minor).toBe(2500)

    const full = await createRental(organizationId)
    await runRental(full, { pickupFuel: 100, returnFuel: 100 })
    expect(await proposalsFor(full.id)).toHaveLength(0)
  })

  it('never proposes a charge for a vehicle returned fuller than it left', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_return_rule = 'same_as_pickup',
       fuel_charge_per_percent_minor = 100`,
    )
    const rental = await createRental(organizationId)
    await runRental(rental, { pickupFuel: 40, returnFuel: 100 })
    expect(await proposalsFor(rental.id)).toHaveLength(0)
  })
})

describe('late return', () => {
  it('ignores a return inside the grace period', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `late_return_charge_method = 'hourly', late_return_grace_minutes = 60,
       late_return_hourly_minor = 1500`,
    )
    const rental = await createRental(organizationId, { endsAt: `now() - interval '30 minutes'` })
    await runRental(rental)
    expect(await proposalsFor(rental.id)).toHaveLength(0)
  })

  it('charges whole hours beyond the grace, rounding up', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `late_return_charge_method = 'hourly', late_return_grace_minutes = 30,
       late_return_hourly_minor = 1500`,
    )
    const rental = await createRental(organizationId, { endsAt: `now() - interval '200 minutes'` })
    await runRental(rental)

    const [late] = await proposalsFor(rental.id)
    // 200 late, 30 forgiven, 170 chargeable, which is three started hours.
    expect(late!.kind).toBe('late_return')
    expect(late!.quantity).toBe('3')
    expect(late!.proposed_amount_minor).toBe(4500)
    expect(late!.basis.grace_minutes).toBe(30)
  })

  it('charges whole days when that is the method', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `late_return_charge_method = 'daily', late_return_grace_minutes = 0,
       late_return_daily_minor = 4000`,
    )
    const rental = await createRental(organizationId, { endsAt: `now() - interval '25 hours'` })
    await runRental(rental)
    const [late] = await proposalsFor(rental.id)
    expect(late!.quantity).toBe('2')
    expect(late!.proposed_amount_minor).toBe(8000)
  })

  it('never lets the hourly remainder cost more than one more day', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `late_return_charge_method = 'hourly_then_daily', late_return_grace_minutes = 0,
       late_return_hourly_minor = 1000, late_return_daily_minor = 4000`,
    )
    // One whole day plus 23 hours. Hourly on the remainder would be 23,000,
    // which is nearly six days' worth for less than one day's lateness.
    const rental = await createRental(organizationId, { endsAt: `now() - interval '47 hours'` })
    await runRental(rental)
    const [late] = await proposalsFor(rental.id)
    expect(late!.proposed_amount_minor).toBe(8000)
  })

  it('applies the cap, and says it did', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `late_return_charge_method = 'daily', late_return_grace_minutes = 0,
       late_return_daily_minor = 4000, late_return_cap_minor = 10000`,
    )
    const rental = await createRental(organizationId, { endsAt: `now() - interval '6 days'` })
    await runRental(rental)
    const [late] = await proposalsFor(rental.id)
    expect(late!.proposed_amount_minor).toBe(10000)
    expect(late!.description).toMatch(/capped/)
  })

  it('does not charge lateness for hours the agency already sold as an extension', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `late_return_charge_method = 'hourly', late_return_grace_minutes = 0,
       late_return_hourly_minor = 1000`,
    )
    // Agreed to end two days ago; extended, for money, to end an hour from now.
    const rental = await createRental(organizationId, { endsAt: `now() - interval '2 days'` })
    await db.sql(`select public.rental_check_out($1, 1000, 100::smallint, null, $2::timestamptz)`, [
      rental.id,
      rental.startsAt,
    ])
    const [targetRow] = await db.sql<{ target: string }>(
      `select (now() + interval '1 hour')::text as target`,
    )
    await db.asUser(ownerId, (session) =>
      extendWithAuthoritativeQuote(session, rental.id, targetRow!.target, 9000, 'Two more days'),
    )
    await db.sql(`select public.rental_check_in($1, 1100, 100::smallint, null, now())`, [rental.id])

    // Back BEFORE the extended return. Nothing late about it.
    expect(await proposalsFor(rental.id)).toHaveLength(0)
  })

  it('charges only the hours beyond the extended return, never from the original one', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `late_return_charge_method = 'hourly', late_return_grace_minutes = 0,
       late_return_hourly_minor = 1000`,
    )
    const rental = await createRental(organizationId, { endsAt: `now() - interval '2 days'` })
    await db.sql(`select public.rental_check_out($1, 1000, 100::smallint, null, $2::timestamptz)`, [
      rental.id,
      rental.startsAt,
    ])
    const [targetRow] = await db.sql<{ target: string }>(
      `select (now() - interval '2 hours')::text as target`,
    )
    await db.asUser(ownerId, (session) =>
      extendWithAuthoritativeQuote(session, rental.id, targetRow!.target, 9000, 'Extension'),
    )
    await db.sql(`select public.rental_check_in($1, 1100, 100::smallint, null, now())`, [rental.id])

    const [late] = await proposalsFor(rental.id)
    // Two hours past the extended return, not 48 past the original.
    expect(late!.quantity).toBe('2')
    expect(late!.proposed_amount_minor).toBe(2000)
    expect(late!.basis.extension_count).toBe(1)
  })
})

describe('deciding a proposal', () => {
  const freshFuelProposal = async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `fuel_charge_method = 'per_percentage_point', fuel_charge_per_percent_minor = 100`,
    )
    const rental = await createRental(organizationId)
    await runRental(rental, { pickupFuel: 100, returnFuel: 80 })
    const [proposal] = await proposalsFor(rental.id)
    return { rentalId: rental.id, proposal: proposal! }
  }

  it('posts nothing until somebody confirms it', async () => {
    const { rentalId } = await freshFuelProposal()
    expect(await chargesOfKind(rentalId, 'fuel')).toHaveLength(0)
  })

  it('posts one line item through the ordinary charge path when confirmed', async () => {
    const { rentalId, proposal } = await freshFuelProposal()
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [
        proposal.id,
      ]),
    )

    const lines = await chargesOfKind(rentalId, 'fuel')
    expect(lines).toHaveLength(1)
    expect(lines[0]!.amount_minor).toBe(2000)

    const [after] = await proposalsFor(rentalId)
    expect(after!.status).toBe('confirmed')
    expect(after!.posted_amount_minor).toBe(2000)
    expect(after!.line_item_id).not.toBeNull()
    expect(after!.decided_by).toBe(staffId)
  })

  it('refuses a second confirmation, so one proposal can never be two charges', async () => {
    const { rentalId, proposal } = await freshFuelProposal()
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [
        proposal.id,
      ]),
    )
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [
          proposal.id,
        ]),
      ),
    ).rejects.toThrow(/already confirmed/i)

    expect(await chargesOfKind(rentalId, 'fuel')).toHaveLength(1)
  })

  it('refuses an adjusted amount with no reason, and accepts one with a reason', async () => {
    const { rentalId, proposal } = await freshFuelProposal()
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_proposed_charge_confirm($1, 500, null, null)`, [
          proposal.id,
        ]),
      ),
    ).rejects.toThrow(/Say why this differs/i)

    await db.asUser(staffId, (session) =>
      session.sql(
        `select public.rental_proposed_charge_confirm($1, 500, 'Goodwill, long-standing customer', null)`,
        [proposal.id],
      ),
    )
    const [after] = await proposalsFor(rentalId)
    expect(after!.posted_amount_minor).toBe(500)
    expect(after!.decision_reason).toMatch(/Goodwill/)
    expect((await chargesOfKind(rentalId, 'fuel'))[0]!.amount_minor).toBe(500)
  })

  it('treats an adjustment to nothing as a waiver, and says so', async () => {
    const { proposal } = await freshFuelProposal()
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_proposed_charge_confirm($1, 0, 'Nothing owed', null)`, [
          proposal.id,
        ]),
      ),
    ).rejects.toThrow(/Waive it, and say why/i)
  })

  it('refuses a waiver with no reason, and records the reason when given', async () => {
    const { rentalId, proposal } = await freshFuelProposal()
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_proposed_charge_waive($1, '   ')`, [proposal.id]),
      ),
    ).rejects.toThrow(/Say why/i)

    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_proposed_charge_waive($1, 'Our pump was out of service')`, [
        proposal.id,
      ]),
    )
    const [after] = await proposalsFor(rentalId)
    expect(after!.status).toBe('waived')
    expect(after!.decision_reason).toBe('Our pump was out of service')
    expect(after!.line_item_id).toBeNull()
    expect(await chargesOfKind(rentalId, 'fuel')).toHaveLength(0)
  })

  it('refuses to decide a proposal belonging to another agency', async () => {
    const { proposal } = await freshFuelProposal()
    await expect(
      db.asUser(outsiderId, (session) =>
        session.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [
          proposal.id,
        ]),
      ),
    ).rejects.toThrow(/not found/i)
  })

  it('does not show one agency the other agency proposals', async () => {
    const { rentalId } = await freshFuelProposal()
    const visible = await db.asUser(outsiderId, (session) =>
      session.sql<{ n: string }>(
        `select count(*)::text n from public.rental_proposed_charges where rental_id = $1`,
        [rentalId],
      ),
    )
    expect(visible[0]!.n).toBe('0')
  })
})

describe('damage', () => {
  const returnedRental = async () => {
    const rental = await createRental(organizationId)
    await runRental(rental)
    return rental
  }

  it('proposes nothing by itself when an incident is reported', async () => {
    await clearPolicy(organizationId)
    await setPolicy(organizationId, `damage_charge_method = 'assessed'`)
    const rental = await returnedRental()
    await reportIncident(rental.id, true)
    expect((await proposalsFor(rental.id)).filter((p) => p.kind === 'damage')).toHaveLength(0)
  })

  it('refuses a member of staff, because a damage figure is a manager’s judgement', async () => {
    // Confirming a fuel charge is the desk's work and staff may do it. Deciding
    // what a repair is worth is not, and the function draws that line itself —
    // there is no policy on the table that could, because the table takes no
    // writes from a browser at any role.
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `damage_charge_method = 'assessed', damage_requires_evidence = false`,
    )
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, false)

    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 25000, 'Panel')`, [
          rental.id,
          incidentId,
        ]),
      ),
    ).rejects.toThrow(/not found/i)
    expect((await proposalsFor(rental.id)).filter((p) => p.kind === 'damage')).toHaveLength(0)

    // And the manager is allowed, so the refusal above is about the rank and
    // not about the fixture.
    await db.asUser(managerId, (session) =>
      session.sql(`select public.rental_propose_damage_charge($1, $2, 25000, 'Panel')`, [
        rental.id,
        incidentId,
      ]),
    )
    expect((await proposalsFor(rental.id)).filter((p) => p.kind === 'damage')).toHaveLength(1)
  })

  it('refuses an assessment from another agency outright', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `damage_charge_method = 'assessed', damage_requires_evidence = false`,
    )
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, false)

    await expect(
      db.asUser(outsiderId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 25000, 'Panel')`, [
          rental.id,
          incidentId,
        ]),
      ),
    ).rejects.toThrow(/not found/i)
  })

  it('refuses an assessment when the agency has configured no damage policy', async () => {
    await clearPolicy(organizationId)
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, true)
    await expect(
      db.asUser(managerId, (session) =>
        session.sql(
          `select public.rental_propose_damage_charge($1, $2, 25000, 'Panel and respray')`,
          [rental.id, incidentId],
        ),
      ),
    ).rejects.toThrow(/has not configured a structured damage policy/i)
  })

  it('refuses an assessment with no evidence when the agency requires it', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `damage_charge_method = 'assessed', damage_requires_evidence = true`,
    )
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, false)
    await expect(
      db.asUser(managerId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 25000, 'Alloy refurb')`, [
          rental.id,
          incidentId,
        ]),
      ),
    ).rejects.toThrow(/requires evidence/i)
  })

  it('refuses an assessment from staff, because an assessment is authorized work', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `damage_charge_method = 'assessed', damage_requires_evidence = false`,
    )
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, false)
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 25000, 'Bumper')`, [
          rental.id,
          incidentId,
        ]),
      ),
    ).rejects.toThrow(/not found/i)
  })

  it('refuses an assessment with no amount, and one with no findings', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `damage_charge_method = 'assessed', damage_requires_evidence = false`,
    )
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, false)
    await expect(
      db.asUser(managerId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 0, 'Nothing')`, [
          rental.id,
          incidentId,
        ]),
      ),
    ).rejects.toThrow(/State the assessed amount/i)
    await expect(
      db.asUser(managerId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 10000, '  ')`, [
          rental.id,
          incidentId,
        ]),
      ),
    ).rejects.toThrow(/Record what the assessment found/i)
  })

  it('proposes the assessed amount, and still requires a confirmation to become money', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `damage_charge_method = 'assessed', damage_requires_evidence = false`,
    )
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, false)
    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.rental_propose_damage_charge($1, $2, 31500, 'Door skin and respray, two quotes')`,
        [rental.id, incidentId],
      ),
    )

    const [proposal] = (await proposalsFor(rental.id)).filter((p) => p.kind === 'damage')
    expect(proposal!.proposed_amount_minor).toBe(31500)
    expect(proposal!.basis.assessed_amount_minor).toBe(31500)
    expect(proposal!.basis.capped_at_excess).toBe(false)
    expect(await chargesOfKind(rental.id, 'damage')).toHaveLength(0)

    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [
        proposal!.id,
      ]),
    )
    expect(await chargesOfKind(rental.id, 'damage')).toHaveLength(1)
  })

  it('refuses a second assessment of the same incident', async () => {
    await clearPolicy(organizationId)
    await setPolicy(
      organizationId,
      `damage_charge_method = 'assessed', damage_requires_evidence = false`,
    )
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, false)
    const assess = () =>
      db.asUser(managerId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 10000, 'Wing')`, [
          rental.id,
          incidentId,
        ]),
      )
    await assess()
    // UAT P1. It used to be a raw unique-index violation, which reached the
    // screen as the generic 23514 sentence. The refusal is correct; what it
    // said was not.
    await expect(assess()).rejects.toThrow(/This incident has already been assessed/i)

    // And exactly one of each record exists, so the refusal did not half-apply.
    const [counts] = await db.sql<{ proposals: string; assessments: string }>(
      `select
         (select count(*)::text from public.rental_proposed_charges
           where rental_id = $1 and incident_id = $2) as proposals,
         (select count(*)::text from public.rental_damage_assessments
           where rental_id = $1 and incident_id = $2) as assessments`,
      [rental.id, incidentId],
    )
    expect(counts!.proposals).toBe('1')
    expect(counts!.assessments).toBe('1')
  })
})

describe('what the proposal engine must never do', () => {
  it('never proposes a distance charge, because distance posts itself', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.rental_proposed_charges where kind = 'distance'`,
    )
    expect(row!.n).toBe('0')
  })

  it('leaves the automatic distance engine in place and still posting', async () => {
    await clearPolicy(organizationId)
    seed += 1
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
         odometer, daily_rate_minor, pricing_model)
       values ($1,'Kia','Ceed',$2,'EUR',0,4000,'daily_included') returning id`,
      [organizationId, `POL-DIST-${seed}`],
    )
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, customer_type, first_name, last_name)
       values ($1,'individual','Distance','Case') returning id`,
      [organizationId],
    )
    const [rental] = await db.sql<{ id: string; starts_at: string }>(
      `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
         currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
         pricing_model, included_distance, distance_rate_minor)
       values ($1,$2,$3, now() - interval '3 days', now(), 'EUR','reserved',4000,3,0,0,
         'daily_included', 100, 25)
       returning id, starts_at::text`,
      [organizationId, vehicle!.id, customer!.id],
    )
    await db.sql(`select public.rental_check_out($1, 500, 100::smallint, null, $2::timestamptz)`, [
      rental!.id,
      rental!.starts_at,
    ])
    await db.sql(`select public.rental_check_in($1, 900, 100::smallint, null, now())`, [rental!.id])

    expect(await chargesOfKind(rental!.id, 'distance')).toHaveLength(1)
    expect(await proposalsFor(rental!.id)).toHaveLength(0)
  })

  it('keeps proposals out of reach of a client that would write one directly', async () => {
    const [row] = await db.sql<{ ins: boolean; upd: boolean; del: boolean }>(
      `select has_table_privilege('authenticated','public.rental_proposed_charges','INSERT') ins,
              has_table_privilege('authenticated','public.rental_proposed_charges','UPDATE') upd,
              has_table_privilege('authenticated','public.rental_proposed_charges','DELETE') del`,
    )
    expect(row).toEqual({ ins: false, upd: false, del: false })
  })

  it('keeps the computation functions off the client surface', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
        where ns.nspname = 'app'
          and p.proname in ('propose_fuel_charges','propose_late_return_charge',
                            'propose_return_charges','rental_policy_snapshot',
                            'set_rental_policy_terms','guard_rental_policy_terms')
          and (has_function_privilege('authenticated', p.oid, 'EXECUTE')
            or has_function_privilege('anon', p.oid, 'EXECUTE'))`,
    )
    expect(row!.n).toBe('0')
  })
})
