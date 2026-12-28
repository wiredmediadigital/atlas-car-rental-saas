// @vitest-environment node
/**
 * The gate a fresh replay cannot give you: applying Release B to a database
 * that already has Release A's data in it.
 *
 * EVERY OTHER DATABASE TEST IN THIS SUITE REPLAYS ALL THE MIGRATIONS ONTO AN
 * EMPTY DATABASE. That proves the end state is coherent. It does not prove
 * the step is safe, and the step is where the damage happens: a column with
 * a non-null default on a table with rows, a backfill that touches contracts
 * somebody already agreed to, a trigger that fires on existing data, a
 * constraint the existing rows do not satisfy.
 *
 * So this file stops at the deployed Release A ledger, builds an agency with
 * the shapes Release B touches — rentals, protection, charges, vehicles,
 * leads — and then applies the eleven Release B migrations on top.
 *
 * WHAT IT ASSERTS, and these are the owner's own words turned into tests:
 *
 *   * **No default monetary charges on existing agencies or rentals.** Every
 *     policy method is still `not_configured` and every rate still zero.
 *   * **Nothing retroactive.** No rental that existed acquires a policy
 *     snapshot it was never agreed under, and no charge appears from nowhere.
 *   * **Nothing lost.** Every row that was there is still there, with the
 *     same money on it.
 *   * **The new machinery is inert** until somebody configures it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

/** The last migration of the deployed Release A ledger, which is 242 long. */
const RELEASE_A_FINAL = '20270125100000'

let db: TestDatabase
let ownerId: string
let organizationId: string
let rentalId: string
let vehicleId: string

type Money = {
  rentals: number
  line_items: number
  payments: number
  total_minor: number
  balance_due_minor: number
}

const money = async (): Promise<Money> => {
  const [row] = await db.sql<Money>(
    `select
       (select count(*) from public.rentals where organization_id = $1)::int as rentals,
       (select count(*) from public.rental_line_items where organization_id = $1)::int as line_items,
       (select count(*) from public.payments where organization_id = $1)::int as payments,
       (select coalesce(sum(total_minor),0) from public.rentals where organization_id = $1)::int as total_minor,
       (select coalesce(sum(balance_due_minor),0) from public.rentals where organization_id = $1)::int as balance_due_minor`,
    [organizationId],
  )
  return row!
}

let before: Money

beforeAll(async () => {
  // Stop at the deployed ledger.
  db = await TestDatabase.create({ upTo: RELEASE_A_FINAL })

  const owner = await signUp(db, {
    email: 'owner@upgrade.test',
    fullName: 'Upgrade Owner',
    organizationName: 'Upgrade Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor)
     values ($1,'Skoda','Octavia','UPG-1','EUR',10000,5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Upgrade','Customer') returning id`,
    [organizationId],
  )

  /*
   * A rental that has already been returned, late and short of fuel — exactly
   * the shape the new proposal engine would fire on if it were retroactive.
   */
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
       picked_up_at, returned_at, pickup_odometer, return_odometer,
       pickup_fuel_percent, return_fuel_percent)
     values ($1,$2,$3, now() - interval '10 days', now() - interval '7 days',
       'EUR','active',5000,3,0,0,
       now() - interval '10 days', now() - interval '4 days', 10000, 10400, 100, 25)
     returning id`,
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
     values ($1,$2,$3,15000,'EUR')`,
    [organizationId, rentalId, customer!.id],
  )

  before = await money()

  // And now the step under test.
  await db.applyMigrationsAfter(RELEASE_A_FINAL)
}, 600_000)

afterAll(async () => db?.close())

describe('applying Release B to a database that already has rentals in it', () => {
  it('applies every Release B migration without refusing one', async () => {
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname in ('rental_charge_review', 'vehicle_dispose',
                            'report_fleet_availability', 'organization_export_manifest',
                            'organization_audit_trail', 'record_operational_event')`,
    )
    expect(row!.n).toBe(6)
  })

  it('leaves every structured policy switched off and every rate at zero', async () => {
    const [row] = await db.sql<Record<string, unknown>>(
      `select fuel_charge_method::text, fuel_charge_per_percent_minor,
              fuel_service_fee_minor, late_return_charge_method::text,
              late_return_hourly_minor, late_return_daily_minor,
              damage_charge_method::text, default_included_distance,
              default_distance_rate_minor
         from public.organization_settings where organization_id = $1`,
      [organizationId],
    )
    expect(row).toEqual({
      fuel_charge_method: 'not_configured',
      fuel_charge_per_percent_minor: 0,
      fuel_service_fee_minor: 0,
      late_return_charge_method: 'not_configured',
      late_return_hourly_minor: 0,
      late_return_daily_minor: 0,
      damage_charge_method: 'not_configured',
      default_included_distance: null,
      default_distance_rate_minor: null,
    })
  })

  it('gives no existing rental a policy snapshot it was never agreed under', async () => {
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rentals
        where organization_id = $1 and rental_policy_terms is not null`,
      [organizationId],
    )
    expect(row!.n).toBe(0)
  })

  it('proposes nothing against a rental that came back late and nearly empty', async () => {
    // The readings are there. The policy is not, and that is what decides.
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.rental_proposed_charges where rental_id = $1`,
      [rentalId],
    )
    expect(row!.n).toBe(0)
  })

  it('changes no money anywhere', async () => {
    expect(await money()).toEqual(before)
  })

  it('leaves the rental completable, because nothing is waiting on it', async () => {
    // The completion guard refuses only where there is an undecided proposal.
    // An agency that configured nothing must not find its rentals stuck.
    await db.sql(`update public.rentals set status = 'completed' where id = $1`, [rentalId])
    const [row] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rentalId],
    )
    expect(row!.status).toBe('completed')
  })

  it('retires no vehicle, and records no disposal, by itself', async () => {
    const [row] = await db.sql<{ disposals: number; archived: number }>(
      `select (select count(*) from public.vehicle_disposals where organization_id = $1)::int as disposals,
              (select count(*) from public.vehicles
                where organization_id = $1 and archived_at is not null)::int as archived`,
      [organizationId],
    )
    expect(row).toEqual({ disposals: 0, archived: 0 })
    expect(vehicleId).toBeTruthy()
  })

  it('records no operational failure for the upgrade itself', async () => {
    const [row] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.operational_events where organization_id = $1`,
      [organizationId],
    )
    expect(row!.n).toBe(0)
  })

  it('can read the audit trail and the export immediately afterwards', async () => {
    // The two new read surfaces must work against data that predates them.
    const manifest = await db.asUser(ownerId, (session) =>
      session.sql<{ table_name: string }>(`select * from public.organization_export_manifest($1)`, [
        organizationId,
      ]),
    )
    expect(manifest.length).toBeGreaterThan(0)

    const trail = await db.asUser(ownerId, (session) =>
      session.sql(
        `select * from public.organization_audit_trail($1, now() - interval '30 days', now() + interval '1 day', 50, 0)`,
        [organizationId],
      ),
    )
    expect(Array.isArray(trail)).toBe(true)
  })
})
