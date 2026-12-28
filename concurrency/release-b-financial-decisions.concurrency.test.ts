/**
 * Release B's two new financial decisions, under real lock contention.
 *
 * WHY THESE TWO. Confirming a proposed charge POSTS MONEY, and retiring a
 * vehicle REMOVES IT FROM THE FLEET. Both are decided by a person pressing a
 * button, which means both will one day be pressed twice — a double click, a
 * retried request, two members of staff at two desks. PGlite cannot exercise
 * that: it is one session, so `select … for update` never contends with
 * anything and a test there proves only that the second call sees the first
 * call's committed result.
 *
 * What has to hold across independent sessions:
 *
 *   * **One confirmation, one charge.** Two concurrent confirmations of the
 *     same proposal must post exactly one line item, and the proposal must
 *     end up pointing at it.
 *   * **One disposal.** Two concurrent retirements of the same vehicle must
 *     leave one live disposal and one archived vehicle.
 *   * **A waiver and a confirmation racing each other** must not produce
 *     both: a charge that was waived and posted is the worst outcome of the
 *     three, because the contract and the record disagree.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { seedFixture, startWorld, type Fixture, type Session, type World } from './support/world'

let world: World
let setup: Session
let fixture: Fixture

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'relb')
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

/**
 * Configures a fuel policy, takes the rental out and brings it back short of
 * fuel, and returns the proposal the engine produced.
 */
async function proposalFor(label: string): Promise<{ rentalId: string; proposalId: string }> {
  await setup.reset()

  const [vehicle] = await setup.query<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Harness', 'Contender', $2, 'USD', 5000) returning id`,
    [fixture.organizationId, `RELB-${label}`],
  )
  /*
   * THE POLICY IS CONFIGURED BEFORE THE RENTAL IS INSERTED, AND THE ORDER IS
   * LOAD-BEARING. `rentals_set_policy_terms` is a BEFORE INSERT trigger: a
   * rental carries the policy that was in force the moment it was created,
   * and changing the agency's settings afterwards does not reach back into
   * it. Written the other way round, this helper produced a rental
   * snapshotted as `not_configured`, the engine proposed nothing, and the
   * first test failed on an undefined proposal while the second passed on
   * settings left behind by the first.
   */
  await setup.query(
    `update public.organization_settings
        set fuel_charge_method = 'per_percentage_point',
            fuel_return_rule = 'full_to_full',
            fuel_tolerance_percent = 0,
            fuel_charge_per_percent_minor = 50,
            fuel_charge_taxable = true
      where organization_id = $1`,
    [fixture.organizationId],
  )

  const [rental] = await setup.query<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
        deposit_minor, tax_rate_bps, daily_rate_minor, billable_days)
     values ($1, $2, $3, now() - interval '3 days', now() - interval '1 hour', 'USD', 'reserved',
             0, 0, 5000, 3)
     returning id`,
    [fixture.organizationId, vehicle!.id, fixture.customerId],
  )

  await setup.asUser(fixture.ownerId)
  await setup.query(
    `select public.rental_check_out($1, 1000, 100::smallint, null, now() - interval '3 days')`,
    [rental!.id],
  )
  await setup.query(`select public.rental_check_in($1, 1100, 40::smallint, null, now())`, [
    rental!.id,
  ])
  await setup.reset()

  const [proposal] = await setup.query<{ id: string }>(
    `select id from public.rental_proposed_charges
      where rental_id = $1 and source = 'fuel_shortfall'`,
    [rental!.id],
  )
  return { rentalId: rental!.id, proposalId: proposal!.id }
}

describe('a proposed charge decided from two sessions at once', () => {
  it('posts exactly one charge when two confirmations race', async () => {
    const { rentalId, proposalId } = await proposalFor('confirm')

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const attempts = await Promise.allSettled([
      a.query(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [proposalId]),
      b.query(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [proposalId]),
    ])

    expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1)

    const [posted] = await setup.query<{ count: number; total: string }>(
      `select count(*)::int as count, coalesce(sum(amount_minor), 0)::text as total
         from public.rental_line_items where rental_id = $1 and kind = 'fuel'`,
      [rentalId],
    )
    // 60 points short at 50 each, posted once.
    expect(posted).toEqual({ count: 1, total: '3000' })

    const [row] = await setup.query<{ status: string; line_item_id: string | null }>(
      `select status, line_item_id from public.rental_proposed_charges where id = $1`,
      [proposalId],
    )
    expect(row!.status).toBe('confirmed')
    expect(row!.line_item_id).not.toBeNull()

    await a.end()
    await b.end()
  }, 120_000)

  it('never both waives and charges when the two race', async () => {
    const { rentalId, proposalId } = await proposalFor('race')

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const attempts = await Promise.allSettled([
      a.query(`select public.rental_proposed_charge_confirm($1, null, null, null)`, [proposalId]),
      b.query(`select public.rental_proposed_charge_waive($1, 'Goodwill at the desk')`, [
        proposalId,
      ]),
    ])

    expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1)

    const [row] = await setup.query<{ status: string; line_item_id: string | null }>(
      `select status, line_item_id from public.rental_proposed_charges where id = $1`,
      [proposalId],
    )
    const [posted] = await setup.query<{ count: number }>(
      `select count(*)::int as count from public.rental_line_items
        where rental_id = $1 and kind = 'fuel'`,
      [rentalId],
    )

    // Whichever won, the contract and the record agree.
    if (row!.status === 'confirmed') {
      expect(row!.line_item_id).not.toBeNull()
      expect(posted!.count).toBe(1)
    } else {
      expect(row!.status).toBe('waived')
      expect(row!.line_item_id).toBeNull()
      expect(posted!.count).toBe(0)
    }

    await a.end()
    await b.end()
  }, 120_000)
})

describe('a vehicle retired from two sessions at once', () => {
  it('records one disposal and archives the vehicle once', async () => {
    await setup.reset()
    const [vehicle] = await setup.query<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Harness', 'Retiree', 'RELB-DISPOSE', 'USD', 5000) returning id`,
      [fixture.organizationId],
    )

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const attempts = await Promise.allSettled([
      a.query(
        `select public.vehicle_dispose($1, 'sold'::public.vehicle_disposal_method, current_date,
           250000, 'USD', 'Buyer A', null, null)`,
        [vehicle!.id],
      ),
      b.query(
        `select public.vehicle_dispose($1, 'scrapped'::public.vehicle_disposal_method, current_date,
           1000, 'USD', 'Buyer B', null, null)`,
        [vehicle!.id],
      ),
    ])

    expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1)

    const [row] = await setup.query<{ disposals: number; archived: number }>(
      `select (select count(*)::int from public.vehicle_disposals where vehicle_id = $1) as disposals,
              (select count(*)::int from public.vehicles
                where id = $1 and archived_at is not null) as archived`,
      [vehicle!.id],
    )
    expect(row).toEqual({ disposals: 1, archived: 1 })

    await a.end()
    await b.end()
  }, 120_000)
})
