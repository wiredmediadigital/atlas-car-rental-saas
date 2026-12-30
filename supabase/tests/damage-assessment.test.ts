// @vitest-environment node
/**
 * UAT P1 — the damage assessment that could not be recorded.
 *
 * THE CASE THIS FILE REPRODUCES. RNT-2026-00065, INC-2026-00003, *Enhanced
 * Vehicle Protection*, agreed customer excess $0.00, assessed damage $350.00.
 * The evidence requirement correctly refused an assessment with nothing
 * attached. Once evidence was attached, the assessment failed with a generic
 * validation error.
 *
 * WHAT WAS ACTUALLY WRONG. `rental_propose_damage_charge` modelled the
 * assessment and the customer's charge as one object. It applied the excess by
 * OVERWRITING the assessed amount, then inserted a proposal unconditionally.
 * At a zero excess that is an insert of zero, which
 * `rental_proposed_charges_amount_check` refuses — correctly. The assessment
 * had nowhere else to live, so it was lost with the insert that failed.
 *
 * WHAT THESE TESTS HOLD. The assessed figure survives every commercial
 * outcome; a charge appears only where the customer actually owes something;
 * no zero-value charge is invented; the deposit is never touched; one incident
 * cannot be assessed or charged twice; and a refusal says what it means.
 *
 * The five scenarios the directive named are each a describe block below:
 * zero excess, partial excess, damage below the excess, no protection, and
 * evidence required.
 *
 * A NOTE ON TYPES. This harness returns `bigint` as a JavaScript number and
 * `numeric` as a string.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string

let seed = 0

type Assessment = {
  id: string
  rental_id: string
  incident_id: string
  assessed_amount_minor: number
  currency: string
  protection_decision: string | null
  excess_caps_liability: boolean
  excess_minor: number | null
  customer_liable_minor: number
  covered_by_protection_minor: number
  capped_at_excess: boolean
  assessment_notes: string
  assessed_by: string | null
  proposed_charge_id: string | null
}

const DEPOSIT_MINOR = 50_000

/** A rental that has been out and come back, carrying a security deposit. */
async function returnedRental(): Promise<{ id: string; vehicleId: string }> {
  seed += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Skoda','Octavia',$2,'EUR',0,5000,'daily') returning id`,
    [organizationId, `DMG-${seed}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Damage',$2) returning id`,
    [organizationId, `Case ${seed}`],
  )
  const [rental] = await db.sql<{ id: string; starts_at: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3, now() - interval '3 days', now(),
       'EUR','reserved',5000,3,0,$4,'daily')
     returning id, starts_at::text`,
    [organizationId, vehicle!.id, customer!.id, DEPOSIT_MINOR],
  )
  // The deposit is collected properly, because a hand-over refuses to proceed
  // until it is. That gives these tests a REAL deposit to prove is untouched.
  await db.sql(
    `select public.rental_record_payment($1::uuid, $2::bigint, 'inbound'::public.payment_direction,
       'deposit'::public.payment_purpose, 'card'::public.payment_method, now(), null, null)`,
    [rental!.id, DEPOSIT_MINOR],
  )
  await db.sql(
    `select public.rental_check_out($1::uuid, 1000::integer, 100::smallint, null, $2::timestamptz)`,
    [rental!.id, rental!.starts_at],
  )
  await db.sql(
    `select public.rental_check_in($1::uuid, 1100::integer, 100::smallint, null, now())`,
    [rental!.id],
  )
  return { id: rental!.id, vehicleId: vehicle!.id }
}

/**
 * Records a protection decision on a rental.
 *
 * `app.guard_rental_protection_decision` refuses a direct write, which is
 * correct — the decision follows the protection recorded on the rental. The
 * session flag is the same escape hatch the protection functions themselves
 * use, and it is used here so the test can construct a rental carrying an
 * agreed excess without replaying the whole protection sale.
 */
async function recordProtection(rentalId: string, decision: string, excessMinor: number | null) {
  const terms = excessMinor === null ? null : JSON.stringify({ customer_excess_minor: excessMinor })
  // Session-scoped rather than transaction-scoped: each db.sql call is its
  // own statement, so a transaction-local setting would be gone by the update.
  await db.sql(`select set_config('pevvy.protection_decision_write', 'on', false)`)
  try {
    await db.sql(
      `update public.rentals
          set protection_decision = $2,
              protection_decision_at = now(),
              protection_decision_by = $3,
              protection_terms = $4::jsonb
        where id = $1`,
      [rentalId, decision, ownerId, terms],
    )
  } finally {
    await db.sql(`select set_config('pevvy.protection_decision_write', 'off', false)`)
  }
}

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

const assess = (rentalId: string, incidentId: string, minor: number, notes: string) =>
  db.asUser(managerId, (session) =>
    session.sql(`select public.rental_propose_damage_charge($1, $2, $3, $4)`, [
      rentalId,
      incidentId,
      minor,
      notes,
    ]),
  )

const assessmentsFor = async (rentalId: string) =>
  db.sql<Assessment>(`select * from public.rental_damage_assessments where rental_id = $1`, [
    rentalId,
  ])

const damageProposalsFor = async (rentalId: string) =>
  db.sql<{
    id: string
    proposed_amount_minor: number
    description: string
    basis: Record<string, unknown>
  }>(
    `select id, proposed_amount_minor, description, basis from public.rental_proposed_charges
      where rental_id = $1 and source = 'damage_assessment'`,
    [rentalId],
  )

const lineItemsFor = async (rentalId: string) =>
  db.sql<{ kind: string; amount_minor: number }>(
    `select kind, amount_minor from public.rental_line_items where rental_id = $1`,
    [rentalId],
  )

/**
 * The deposit, read three ways, because "do not deduct from the deposit" has
 * three distinct failure modes: the held figure changing, a release appearing,
 * and a payment being allocated against it.
 */
async function depositState(rentalId: string) {
  const [row] = await db.sql<{
    held: number
    releases: string
    deductions: string
    allocated: string
  }>(
    `select r.deposit_minor as held,
            (select count(*)::text from public.rental_deposit_releases d
              where d.rental_id = r.id) as releases,
            (select count(*)::text from public.payments p
              where p.rental_id = r.id) as deductions,
            (select coalesce(sum(a.amount_minor), 0)::text from public.payment_allocations a
               join public.payments p2 on p2.id = a.payment_id
              where p2.rental_id = r.id) as allocated
       from public.rentals r where r.id = $1`,
    [rentalId],
  )
  return row!
}

async function setDamagePolicy(requiresEvidence: boolean, excessCaps = true) {
  await db.sql(
    `update public.organization_settings set
       damage_charge_method = 'assessed',
       damage_requires_evidence = $2,
       damage_excess_caps_liability = $3
     where organization_id = $1`,
    [organizationId, requiresEvidence, excessCaps],
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@damage.test',
    fullName: 'Damage Owner',
    organizationName: 'Damage Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@damage.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'staff@damage.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2
      where organization_id = $1`,
    [organizationId, DEPOSIT_MINOR],
  )

  await setDamagePolicy(false)
}, 180_000)

afterAll(async () => {
  await db?.close()
})

// ---------------------------------------------------------------------------
// 1. Zero excess — the owner's case
// ---------------------------------------------------------------------------

describe('a zero excess, which is what the owner hit', () => {
  it('records the full assessment and raises no charge at all', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 35_000, 'Rear quarter panel, two quotes')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment).toBeDefined()

    // The $350 survives in full. This is the figure that used to be destroyed.
    expect(assessment!.assessed_amount_minor).toBe(35_000)
    expect(assessment!.customer_liable_minor).toBe(0)
    expect(assessment!.covered_by_protection_minor).toBe(35_000)
    expect(assessment!.capped_at_excess).toBe(true)
    expect(assessment!.excess_minor).toBe(0)
    expect(assessment!.protection_decision).toBe('accepted')
    expect(assessment!.assessment_notes).toBe('Rear quarter panel, two quotes')

    // No charge, and specifically no invented zero-value one.
    expect(assessment!.proposed_charge_id).toBeNull()
    expect(await damageProposalsFor(rental.id)).toHaveLength(0)
    expect((await lineItemsFor(rental.id)).filter((l) => l.kind === 'damage')).toHaveLength(0)
  })

  it('attributes the assessment to the manager who made it', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 12_000, 'Wing mirror')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment!.assessed_by).toBe(managerId)
  })

  it('leaves the security deposit entirely alone', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const before = await depositState(rental.id)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 35_000, 'Panel')

    expect(await depositState(rental.id)).toEqual(before)
    // The deposit really is held: collected in full at hand-over.
    expect(before.held).toBe(DEPOSIT_MINOR)
    expect(before.deductions).toBe('1')
    // And none of it has been released or applied to anything.
    expect(before.releases).toBe('0')
    expect(before.allocated).toBe('0')
  })

  it('keeps the incident and its evidence exactly as they were', async () => {
    await setDamagePolicy(true)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 35_000, 'Panel, photographed')

    const [row] = await db.sql<{ attachments: string; status: string }>(
      `select (select count(*)::text from public.incident_attachments a
                where a.incident_id = i.id) as attachments,
              i.status::text
         from public.incidents i where i.id = $1`,
      [incidentId],
    )
    expect(row!.attachments).toBe('1')
    // An assessment is not a resolution. It does not close the incident.
    expect(row!.status).toBe('open')
  })

  it('refuses a second assessment, even though the first raised no charge', async () => {
    /*
     * The duplicate guard used to be a unique index on the PROPOSAL. A fully
     * covered assessment raises no proposal, so without the guard on the
     * assessment itself this is exactly the case where an incident could be
     * assessed over and over.
     */
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 35_000, 'Panel')
    await expect(assess(rental.id, incidentId, 40_000, 'Panel, revised')).rejects.toThrow(
      /This incident has already been assessed/i,
    )

    const assessments = await assessmentsFor(rental.id)
    expect(assessments).toHaveLength(1)
    expect(assessments[0]!.assessed_amount_minor).toBe(35_000)
  })
})

// ---------------------------------------------------------------------------
// 2. Partial excess
// ---------------------------------------------------------------------------

describe('a partial excess', () => {
  it('charges the excess, keeps the assessment whole, and records the split', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 10_000)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 35_000, 'Rear panel and bumper')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment!.assessed_amount_minor).toBe(35_000)
    expect(assessment!.customer_liable_minor).toBe(10_000)
    expect(assessment!.covered_by_protection_minor).toBe(25_000)
    expect(assessment!.capped_at_excess).toBe(true)

    const [proposal] = await damageProposalsFor(rental.id)
    expect(proposal!.proposed_amount_minor).toBe(10_000)
    expect(proposal!.description).toMatch(/limited to the protection excess/i)
    expect(assessment!.proposed_charge_id).toBe(proposal!.id)

    // The basis still carries every key the return review already read, so an
    // assessment made before this change and one made after explain the same.
    expect(proposal!.basis.assessed_amount_minor).toBe(35_000)
    expect(proposal!.basis.excess_minor).toBe(10_000)
    expect(proposal!.basis.capped_at_excess).toBe(true)
    expect(proposal!.basis.protection_decision).toBe('accepted')
  })

  it('still requires a confirmation before the excess becomes money', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 10_000)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 35_000, 'Panel')

    expect((await lineItemsFor(rental.id)).filter((l) => l.kind === 'damage')).toHaveLength(0)

    const [proposal] = await damageProposalsFor(rental.id)
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [
        proposal!.id,
      ]),
    )

    const charges = (await lineItemsFor(rental.id)).filter((l) => l.kind === 'damage')
    expect(charges).toHaveLength(1)
    expect(charges[0]!.amount_minor).toBe(10_000)
    // Confirming a charge is not a deposit deduction either: the held
    // deposit is still whole and still allocated to nothing.
    const after = await depositState(rental.id)
    expect(after.held).toBe(DEPOSIT_MINOR)
    expect(after.allocated).toBe('0')
    expect(after.releases).toBe('0')
  })
})

// ---------------------------------------------------------------------------
// 3. Damage below the excess
// ---------------------------------------------------------------------------

describe('damage below the excess', () => {
  it('charges what was assessed, because the excess is a ceiling and not a price', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 50_000)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 4_000, 'Kerbed alloy')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment!.assessed_amount_minor).toBe(4_000)
    expect(assessment!.customer_liable_minor).toBe(4_000)
    expect(assessment!.covered_by_protection_minor).toBe(0)
    expect(assessment!.capped_at_excess).toBe(false)

    const [proposal] = await damageProposalsFor(rental.id)
    expect(proposal!.proposed_amount_minor).toBe(4_000)
    expect(proposal!.description).toMatch(/as assessed/i)
  })
})

// ---------------------------------------------------------------------------
// 4. No protection
// ---------------------------------------------------------------------------

describe('no protection on the rental', () => {
  it('charges the whole assessment when protection was declined', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'declined', null)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 35_000, 'Panel')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment!.customer_liable_minor).toBe(35_000)
    expect(assessment!.covered_by_protection_minor).toBe(0)
    expect(assessment!.excess_minor).toBeNull()
    expect(assessment!.capped_at_excess).toBe(false)
    expect(assessment!.protection_decision).toBe('declined')

    const [proposal] = await damageProposalsFor(rental.id)
    expect(proposal!.proposed_amount_minor).toBe(35_000)
  })

  it('charges the whole assessment when nothing was recorded at all', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 22_500, 'Windscreen')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment!.protection_decision).toBe('not_recorded')
    expect(assessment!.customer_liable_minor).toBe(22_500)
    expect(assessment!.excess_minor).toBeNull()
  })

  it('ignores the excess when the agency says it does not cap liability', async () => {
    await setDamagePolicy(false, false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)

    await assess(rental.id, incidentId, 35_000, 'Panel')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment!.excess_caps_liability).toBe(false)
    expect(assessment!.customer_liable_minor).toBe(35_000)
    expect(assessment!.covered_by_protection_minor).toBe(0)
    expect((await damageProposalsFor(rental.id))[0]!.proposed_amount_minor).toBe(35_000)
    await setDamagePolicy(false, true)
  })
})

// ---------------------------------------------------------------------------
// 5. Evidence required
// ---------------------------------------------------------------------------

describe('evidence required', () => {
  it('refuses an assessment with nothing attached, and says why', async () => {
    await setDamagePolicy(true)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, false)

    await expect(assess(rental.id, incidentId, 35_000, 'Panel')).rejects.toThrow(
      /requires evidence before damage is charged/i,
    )
  })

  it('leaves nothing behind when it refuses', async () => {
    /*
     * The refusal the owner met first was correct. What must not happen is a
     * half-written record: an assessment with no charge, or a charge with no
     * assessment, either of which would block the retry that follows.
     */
    await setDamagePolicy(true)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, false)

    await expect(assess(rental.id, incidentId, 35_000, 'Panel')).rejects.toThrow(/evidence/i)
    expect(await assessmentsFor(rental.id)).toHaveLength(0)
    expect(await damageProposalsFor(rental.id)).toHaveLength(0)

    // Attach the evidence and the same assessment now succeeds. This is the
    // owner's exact sequence, end to end.
    await db.sql(
      `insert into public.incident_attachments (organization_id, incident_id, kind,
         storage_path, file_name, content_type, byte_size, uploaded_by)
       values ($1,$2,'photo',$3,'damage.jpg','image/jpeg',1234,$4)`,
      [organizationId, incidentId, `incidents/${incidentId}/retry.jpg`, ownerId],
    )

    await assess(rental.id, incidentId, 35_000, 'Rear quarter panel, two quotes')

    const [assessment] = await assessmentsFor(rental.id)
    expect(assessment!.assessed_amount_minor).toBe(35_000)
    expect(assessment!.customer_liable_minor).toBe(0)
    expect(assessment!.proposed_charge_id).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Reading it back, and the boundaries
// ---------------------------------------------------------------------------

describe('reading assessments back', () => {
  it('lists an assessment that produced no charge, which no charge review can', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 35_000, 'Covered in full')

    const rows = await db.asUser(staffId, (session) =>
      session.sql<{
        assessed_amount_minor: number
        customer_liable_minor: number
        incident_reference: string
        assessed_by_name: string | null
        proposed_charge_id: string | null
      }>(`select * from public.rental_damage_assessment_list($1)`, [rental.id]),
    )

    expect(rows).toHaveLength(1)
    expect(rows[0]!.assessed_amount_minor).toBe(35_000)
    expect(rows[0]!.customer_liable_minor).toBe(0)
    expect(rows[0]!.incident_reference).toMatch(/^INC-/)
    expect(rows[0]!.proposed_charge_id).toBeNull()
  })

  it('carries what the incident said happened, so the record reads on its own', async () => {
    /*
     * RC-UAT-002. The acceptance surface shows "Scratch on rear passenger
     * door" beside INC-2026-00003. The reference alone identifies the
     * incident without saying what it was, and nothing in the browser can
     * derive the description from it.
     */
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 35_000, 'Covered in full')

    const [description] = await db.sql<{ description: string }>(
      `select description from public.incidents where id = $1`,
      [incidentId],
    )
    const rows = await db.asUser(staffId, (session) =>
      session.sql<{ incident_description: string }>(
        `select * from public.rental_damage_assessment_list($1)`,
        [rental.id],
      ),
    )

    expect(rows[0]!.incident_description).toBe(description!.description)
  })

  it('says a covered assessment raised no charge, rather than leaving a blank', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 35_000, 'Covered in full')

    const rows = await db.asUser(staffId, (session) =>
      session.sql<{ proposed_charge_id: string | null; proposed_charge_status: string | null }>(
        `select * from public.rental_damage_assessment_list($1)`,
        [rental.id],
      ),
    )

    expect(rows[0]!.proposed_charge_id).toBeNull()
    // Null is the outcome "no charge was raised", not a missing value.
    expect(rows[0]!.proposed_charge_status).toBeNull()
  })

  it('reports the status of the charge an assessment did raise', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 10_000)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 35_000, 'Above the excess')

    const rows = await db.asUser(staffId, (session) =>
      session.sql<{
        customer_liable_minor: number
        proposed_charge_id: string | null
        proposed_charge_status: string | null
      }>(`select * from public.rental_damage_assessment_list($1)`, [rental.id]),
    )

    expect(rows[0]!.customer_liable_minor).toBe(10_000)
    expect(rows[0]!.proposed_charge_id).not.toBeNull()
    // Still a proposal. Assessing is not deciding, and the status says so.
    expect(rows[0]!.proposed_charge_status).toBe('proposed')
  })

  it('keeps the terms an assessment was decided under when the catalogue changes', async () => {
    /*
     * The protection terms are COPIED into the assessment at the moment it is
     * made. A package reconfigured next month must not restate what an
     * assessment was decided under, or last quarter's assessments silently
     * acquire this quarter's excess.
     */
    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 35_000, 'Covered in full')

    const read = async () =>
      (
        await db.asUser(staffId, (session) =>
          session.sql<{
            excess_minor: number | null
            customer_liable_minor: number
            covered_by_protection_minor: number
            protection_decision: string | null
          }>(`select * from public.rental_damage_assessment_list($1)`, [rental.id]),
        )
      )[0]!

    const before = await read()
    expect(before.excess_minor).toBe(0)
    expect(before.customer_liable_minor).toBe(0)

    // The agency raises the excess on every product it sells...
    await db.sql(`update public.optional_products set customer_excess_minor = 50000`)
    // ...and the rental's own agreed terms are restated too, which is the
    // stronger case: the assessment copied them, so even this must not reach
    // back and rewrite what was already decided.
    await recordProtection(rental.id, 'accepted', 50_000)

    const after = await read()
    expect(after).toEqual(before)
    expect(after.excess_minor).toBe(0)
    expect(after.customer_liable_minor).toBe(0)
    expect(after.covered_by_protection_minor).toBe(35_000)
  })

  it('shows one agency nothing of another agency', async () => {
    const other = await signUp(db, {
      email: 'owner@otherdamage.test',
      fullName: 'Other Owner',
      organizationName: 'Other Damage Agency',
    })

    await setDamagePolicy(false)
    const rental = await returnedRental()
    await recordProtection(rental.id, 'accepted', 0)
    const incidentId = await reportIncident(rental.id, true)
    await assess(rental.id, incidentId, 35_000, 'Panel')

    await expect(
      db.asUser(other.userId, (session) =>
        session.sql(`select * from public.rental_damage_assessment_list($1)`, [rental.id]),
      ),
    ).rejects.toThrow(/not found/i)

    const visible = await db.asUser(other.userId, (session) =>
      session.sql<{ n: string }>(`select count(*)::text n from public.rental_damage_assessments`),
    )
    expect(visible[0]!.n).toBe('0')
  })

  it('refuses an assessment from staff, because it is a manager judgement', async () => {
    await setDamagePolicy(false)
    const rental = await returnedRental()
    const incidentId = await reportIncident(rental.id, true)

    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_propose_damage_charge($1, $2, 10000, 'Bumper')`, [
          rental.id,
          incidentId,
        ]),
      ),
    ).rejects.toThrow(/not found/i)
  })
})

describe('what must never happen', () => {
  it('never writes a zero-value proposed charge', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.rental_proposed_charges where proposed_amount_minor <= 0`,
    )
    expect(row!.n).toBe('0')
  })

  it('keeps the zero-amount guard on proposals in place', async () => {
    // The correction is that no zero-amount proposal is ATTEMPTED. The
    // constraint that caught the old one is correct and stays.
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from pg_constraint
        where conrelid = 'public.rental_proposed_charges'::regclass
          and conname = 'rental_proposed_charges_amount_check'`,
    )
    expect(row!.n).toBe('1')
  })

  it('always splits an assessment into exactly what it was assessed at', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.rental_damage_assessments
        where customer_liable_minor + covered_by_protection_minor <> assessed_amount_minor`,
    )
    expect(row!.n).toBe('0')
  })

  it('never posts a damage charge without a confirmation', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.rental_line_items l
        where l.kind = 'damage'
          and not exists (
            select 1 from public.rental_proposed_charges p
             where p.line_item_id = l.id and p.status = 'confirmed')`,
    )
    expect(row!.n).toBe('0')
  })

  it('never deducts from a deposit as part of an assessment', async () => {
    const [row] = await db.sql<{ releases: string; allocated: string }>(
      `select (select count(*)::text from public.rental_deposit_releases) as releases,
              (select coalesce(sum(amount_minor), 0)::text from public.payment_allocations)
                as allocated`,
    )
    // Not one deposit has been released, and not one penny of any deposit has
    // been allocated against a charge, across every scenario in this file.
    expect(row!.releases).toBe('0')
    expect(row!.allocated).toBe('0')
  })
})
