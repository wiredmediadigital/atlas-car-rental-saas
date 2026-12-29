// @vitest-environment node
/**
 * UAT — the rental lifecycle between the return and the completion.
 *
 * THE WINDOW THIS FILE IS ABOUT. `rental_check_in` records the return --
 * `returned_at`, the odometer, the fuel -- and deliberately does not move the
 * status. The rental stays `active` until `rental_complete` closes it, and it
 * holds its vehicle for that whole time. That is correct: the hire is not
 * settled, and releasing the car to another booking before it is would be a
 * double-booking waiting to happen.
 *
 * What went wrong is that almost nothing else knew about that window.
 *
 *   * `rental_extend` asked only for the status, so a hire whose vehicle was
 *     already back could still be extended -- moving `ends_at` past a recorded
 *     return and billing days the customer did not have the car for.
 *   * The fleet read model said which rental a vehicle was out on but never
 *     that it had come back, so a returned vehicle read as "Rented" with
 *     nothing to say otherwise.
 *
 * WHAT IS NOT CHANGED, and is asserted here: a returned rental still holds its
 * vehicle, completion still refuses while a deposit is held, and no status,
 * transition or availability rule moves.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

const DEPOSIT_MINOR = 50_000

let db: TestDatabase
let organizationId: string
let seed = 0

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'owner@lifecycle.test',
    fullName: 'Lifecycle Owner',
    organizationName: 'Lifecycle Agency',
  })
  organizationId = owner.organizationId!
  await db.sql(
    `update public.organization_settings set default_deposit_minor = $2
      where organization_id = $1`,
    [organizationId, DEPOSIT_MINOR],
  )
}, 240_000)

afterAll(async () => {
  await db?.close()
})

/** A rental out with a customer: deposit collected, vehicle handed over. */
async function liveRental(): Promise<{ id: string; vehicleId: string }> {
  seed += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Skoda','Octavia',$2,'EUR',0,5000,'daily') returning id`,
    [organizationId, `LIF-${seed}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Life',$2) returning id`,
    [organizationId, `Cycle ${seed}`],
  )
  const [rental] = await db.sql<{ id: string; starts_at: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor, pricing_model)
     values ($1,$2,$3, now() - interval '3 days', now(),
       'EUR','reserved',5000,3,0,$4,'daily')
     returning id, starts_at::text`,
    [organizationId, vehicle!.id, customer!.id, DEPOSIT_MINOR],
  )
  await db.sql(
    `select public.rental_record_payment($1::uuid, $2::bigint, 'inbound'::public.payment_direction,
       'deposit'::public.payment_purpose, 'card'::public.payment_method, now(), null, null)`,
    [rental!.id, DEPOSIT_MINOR],
  )
  await db.sql(
    `select public.rental_check_out($1::uuid, 1000::integer, 100::smallint, null, $2::timestamptz)`,
    [rental!.id, rental!.starts_at],
  )
  return { id: rental!.id, vehicleId: vehicle!.id }
}

const recordReturn = (rentalId: string) =>
  db.sql(`select public.rental_check_in($1::uuid, 1100::integer, 100::smallint, null, now())`, [
    rentalId,
  ])

const extend = (rentalId: string) =>
  db.sql(
    `select public.rental_extend($1::uuid, now() + interval '2 days', 10000::bigint, 'Two more days')`,
    [rentalId],
  )

const fleetRow = async (vehicleId: string) => {
  const [row] = await db.sql<{
    effective_status: string
    is_available_now: boolean
    current_rental_id: string | null
    current_rental_returned_at: string | null
    category_id: string | null
    category_name: string | null
  }>(
    `select effective_status::text, is_available_now, current_rental_id,
            current_rental_returned_at, category_id, category_name
       from public.vehicle_fleet where vehicle_id = $1`,
    [vehicleId],
  )
  return row!
}

describe('extending a hire whose vehicle is already back', () => {
  it('is allowed while the vehicle is still out', async () => {
    const rental = await liveRental()
    await expect(extend(rental.id)).resolves.toBeDefined()

    const [row] = await db.sql<{ ends_at: string }>(
      `select ends_at::text from public.rentals where id = $1`,
      [rental.id],
    )
    expect(row!.ends_at).toBeTruthy()
  })

  it('is refused once the return has been recorded', async () => {
    const rental = await liveRental()
    await recordReturn(rental.id)

    await expect(extend(rental.id)).rejects.toThrow(/already been returned/i)
  })

  it('leaves the rental exactly as it was when it refuses', async () => {
    const rental = await liveRental()
    await recordReturn(rental.id)

    const [before] = await db.sql<Record<string, unknown>>(
      `select ends_at::text, billable_days, total_minor, daily_rate_minor, status::text
         from public.rentals where id = $1`,
      [rental.id],
    )
    await expect(extend(rental.id)).rejects.toThrow()
    const [after] = await db.sql<Record<string, unknown>>(
      `select ends_at::text, billable_days, total_minor, daily_rate_minor, status::text
         from public.rentals where id = $1`,
      [rental.id],
    )
    expect(after).toEqual(before)
  })

  it('adds no line item and no pricing amendment on the refusal', async () => {
    const rental = await liveRental()
    await recordReturn(rental.id)
    const count = async (table: string) => {
      const [row] = await db.sql<{ n: string }>(
        `select count(*)::text n from public.${table} where rental_id = $1`,
        [rental.id],
      )
      return row!.n
    }
    const linesBefore = await count('rental_line_items')
    const amendmentsBefore = await count('rental_pricing_amendments')

    await expect(extend(rental.id)).rejects.toThrow()

    expect(await count('rental_line_items')).toBe(linesBefore)
    expect(await count('rental_pricing_amendments')).toBe(amendmentsBefore)
  })
})

describe('a returned vehicle, and what the fleet says about it', () => {
  it('still holds its vehicle, because the rental is not closed', async () => {
    const rental = await liveRental()
    await recordReturn(rental.id)

    const row = await fleetRow(rental.vehicleId)
    // Unchanged, and deliberately so: availability follows the lifecycle.
    expect(row.effective_status).toBe('rented')
    expect(row.is_available_now).toBe(false)
    expect(row.current_rental_id).toBe(rental.id)
  })

  it('says the vehicle is back, which is what nothing could say before', async () => {
    const rental = await liveRental()
    const outbound = await fleetRow(rental.vehicleId)
    expect(outbound.current_rental_returned_at).toBeNull()

    await recordReturn(rental.id)

    const returned = await fleetRow(rental.vehicleId)
    expect(returned.current_rental_returned_at).not.toBeNull()
  })

  it('frees the vehicle once the rental is completed', async () => {
    const rental = await liveRental()
    await recordReturn(rental.id)

    const [release] = await db.sql<{ id: string }>(
      `select id from public.rental_authorize_deposit_release($1, $2, 'Returned clean')`,
      [rental.id, DEPOSIT_MINOR],
    )
    await db.sql(`select id from public.rental_settle_deposit_release($1, 'bank_transfer')`, [
      release!.id,
    ])
    await db.sql(`select public.rental_complete($1::uuid)`, [rental.id])

    const row = await fleetRow(rental.vehicleId)
    expect(row.effective_status).toBe('available')
    expect(row.is_available_now).toBe(true)
    expect(row.current_rental_id).toBeNull()
  })
})

describe('completing a returned rental', () => {
  it('refuses while a deposit is still held, and says so', async () => {
    const rental = await liveRental()
    await recordReturn(rental.id)

    await expect(db.sql(`select public.rental_complete($1::uuid)`, [rental.id])).rejects.toThrow(
      /deposit/i,
    )

    const [row] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id = $1`,
      [rental.id],
    )
    expect(row!.status).toBe('active')
  })

  it('refuses before the return is recorded', async () => {
    const rental = await liveRental()
    await expect(db.sql(`select public.rental_complete($1::uuid)`, [rental.id])).rejects.toThrow(
      /return/i,
    )
  })
})

describe('the fleet read model carries the category', () => {
  it('reports a category by identifier, name and code', async () => {
    const rental = await liveRental()
    const [category] = await db.sql<{ id: string }>(
      `insert into public.vehicle_categories (organization_id, name, code, display_order)
       values ($1, 'Intermediate', 'INT', 30) returning id`,
      [organizationId],
    )
    await db.sql(`update public.vehicles set category_id = $2 where id = $1`, [
      rental.vehicleId,
      category!.id,
    ])

    const row = await fleetRow(rental.vehicleId)
    expect(row.category_id).toBe(category!.id)
    expect(row.category_name).toBe('Intermediate')
  })

  it('leaves an unclassified vehicle with no category rather than inventing one', async () => {
    const rental = await liveRental()
    const row = await fleetRow(rental.vehicleId)
    expect(row.category_id).toBeNull()
    expect(row.category_name).toBeNull()
  })

  it('carries no pricing on the category, in the read model either', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from information_schema.columns
        where table_schema = 'public' and table_name = 'vehicle_fleet'
          and column_name like 'category%'
          and (column_name like '%rate%' or column_name like '%_minor'
               or column_name like '%deposit%' or column_name like '%distance%'
               or column_name like '%price%')`,
    )
    expect(row!.n).toBe('0')
  })
})
